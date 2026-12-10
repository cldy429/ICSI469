// Keep more detail than the previous 640px upload while honoring the existing
// 250KB server limit, including noisy phone-camera frames.
export async function encodeCameraFrame(video, canvas) {
  let scale = Math.min(1, 960 / video.videoWidth, 960 / video.videoHeight);
  if (!Number.isFinite(scale) || !video.videoWidth || !video.videoHeight) return null;
  for (let attempt = 0; attempt < 3; attempt++) {
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    for (const quality of [.78, .62, .44]) {
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (blob && blob.size <= 250000) return blob;
    }
    scale *= .75;
  }
  throw new Error('Камерын кадр хэт том байна.');
}
