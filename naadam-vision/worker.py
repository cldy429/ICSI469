"""Pull the latest phone JPEGs, detect people locally, and return boxes to Cloudflare.

No images, audio, annotated frames or inference videos are saved to disk.
Only the public YOLO weights and package settings are cached.
"""
import argparse
import getpass
import json
import os
from pathlib import Path
import sys
import threading
import time

HERE = Path(__file__).resolve().parent
CACHE = HERE / ".cache"
CACHE.mkdir(exist_ok=True)
os.environ.setdefault("YOLO_CONFIG_DIR", str(CACHE / "settings"))
os.environ.setdefault("YOLO_AUTOINSTALL", "false")
os.environ.setdefault("YOLO_VERBOSE", "false")


def detect(model, image, device="cpu", confidence=0.25, image_size=960):
    result = model.predict(image, classes=[0], conf=confidence, max_det=32,
                           imgsz=image_size, device=device, verbose=False, save=False)[0]
    boxes = result.boxes
    detections = []
    if boxes is not None:
        for coords, confidence in zip(boxes.xyxyn.cpu().tolist(), boxes.conf.cpu().tolist()):
            x1, y1, x2, y2 = [max(0.0, min(1.0, float(n))) for n in coords]
            if x2 > x1 and y2 > y1:
                detections.append(dict(x1=x1, y1=y1, x2=x2, y2=y2, score=float(confidence)))
    return detections


def main():
    parser = argparse.ArgumentParser(description="Naadam phone-camera person detector")
    parser.add_argument("--base", default="http://localhost:8787", help="Frontend origin, e.g. https://naadam.website")
    parser.add_argument("--room", help="Six-character demo room code")
    parser.add_argument("--device", default="cpu", help="YOLO inference device: cpu, mps, or 0 for CUDA")
    parser.add_argument("--image", help="Run one offline person-detection check instead of joining a room")
    parser.add_argument("--confidence", type=float, default=0.25, help="Person confidence threshold (0.25 to 1)")
    parser.add_argument("--imgsz", type=int, choices=(640, 960), default=960, help="Inference image size; 960 keeps more detail for people on another screen")
    args = parser.parse_args()
    if not 0.25 <= args.confidence <= 1:
        parser.error("--confidence must be between 0.25 and 1")
    if not args.image and not args.room:
        parser.error("--room is required (create a room on /sensors.html first)")
    base = args.base.rstrip("/")
    if not base.startswith(("https://", "http://localhost:", "http://127.0.0.1:")):
        parser.error("Use HTTPS for a remote demo, or localhost for development")
    key = "" if args.image else os.environ.get("NAADAM_SENSOR_TOKEN") or getpass.getpass("Demo server key (paste, then Enter): ").strip()
    if not args.image and not key:
        parser.error("A demo server key is required")

    print("Loading YOLO11n. The first start downloads its public model weights.", flush=True)
    import requests
    import torch
    from PIL import Image
    import io
    from ultralytics import YOLO, settings
    settings.update({"sync": False})
    torch.set_num_threads(max(1, min(4, os.cpu_count() or 2)))
    model = YOLO(str(CACHE / "yolo11n.pt"))
    # Warm up before reporting that the detector is ready.
    model.predict(Image.new("RGB", (640, 480)), classes=[0], imgsz=args.imgsz,
                  device=args.device, verbose=False, save=False)
    if args.image:
        with Image.open(args.image) as image:
            print(json.dumps({"model": "YOLO11n", "confidence": args.confidence, "imageSize": args.imgsz,
                              "detections": detect(model, image.convert("RGB"), args.device, args.confidence, args.imgsz)}))
        return

    root = base + "/api/sensors/" + args.room.upper()
    session = requests.Session()
    session.headers["Authorization"] = "Bearer " + key
    stopped = threading.Event()
    status = {"error": ""}

    def heartbeat():
        heartbeat_session = requests.Session()
        heartbeat_session.headers["Authorization"] = "Bearer " + key
        while not stopped.is_set():
            try:
                response = heartbeat_session.post(root + "/vision/heartbeat",
                                                  json={"model": "YOLO11n", "error": status["error"]}, timeout=(5, 10))
                if response.status_code in (401, 404, 410):
                    print("Room ended or key rejected. Create/rejoin the demo room.", flush=True)
                    stopped.set()
            except requests.RequestException:
                pass
            stopped.wait(2)
        heartbeat_session.close()

    thread = threading.Thread(target=heartbeat, daemon=True)
    thread.start()
    seen = {}
    print("Detector ready for room " + args.room.upper() + " at " + base +
          " (image size " + str(args.imgsz) + ", confidence " + str(args.confidence) + ")", flush=True)
    try:
        while not stopped.is_set():
            try:
                response = session.get(root + "/vision/jobs", timeout=(5, 12))
                if response.status_code in (401, 404, 410):
                    print("Room ended or key rejected.", flush=True)
                    break
                response.raise_for_status()
                jobs = response.json()["jobs"]
                for job in jobs:
                    if stopped.is_set() or seen.get(job["deviceId"]) == job["frameId"]:
                        continue
                    # Only fetch the current frame. If it was replaced while waiting,
                    # skip it instead of accumulating a latency-producing frame queue.
                    image_response = session.get(root + "/devices/" + job["deviceId"] + "/frame",
                                                 params={"id": job["frameId"]}, timeout=(5, 12))
                    if image_response.status_code == 409:
                        continue
                    image_response.raise_for_status()
                    seen[job["deviceId"]] = job["frameId"]
                    started = time.perf_counter()
                    with Image.open(io.BytesIO(image_response.content)) as image:
                        if image.width > 2048 or image.height > 2048:
                            raise ValueError("Unexpected frame dimensions")
                        image.load()
                        boxes = detect(model, image.convert("RGB"), args.device, args.confidence, args.imgsz)
                    milliseconds = (time.perf_counter() - started) * 1000
                    posted = session.post(root + "/vision/results", json={
                        "deviceId": job["deviceId"], "frameId": job["frameId"],
                        "detections": boxes, "inferenceMs": milliseconds, "model": "YOLO11n",
                    }, timeout=(5, 12))
                    if posted.status_code == 409:
                        status["error"] = "Camera frame expired before its result arrived; skipping this frame."
                        print("Camera " + job["deviceId"][:8] + ": obsolete result skipped", flush=True)
                        continue
                    posted.raise_for_status()
                    status["error"] = ""
                    print("Camera " + job["deviceId"][:8] + ": " + str(len(boxes)) +
                          " people, " + str(round(milliseconds)) + " ms", flush=True)
                stopped.wait(.35)
            except (requests.RequestException, ValueError, OSError) as exc:
                status["error"] = type(exc).__name__ + ": connection or frame failed; retrying"
                print(status["error"], flush=True)
                stopped.wait(2)
    except KeyboardInterrupt:
        print("\nDetector stopped.", flush=True)
    finally:
        stopped.set()
        thread.join(timeout=2)
        session.close()


if __name__ == "__main__":
    main()
