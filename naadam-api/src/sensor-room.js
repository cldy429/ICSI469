import {DurableObject} from 'cloudflare:workers';
import {json, readJson, streamEvents} from './responses.js';
import {ROOM_TTL, VISION_TTL, AUDIO_TTL, calibration, pcmLevel, audioMeasurement, soundField, observations, trackPeople, validDetections} from './sensor-analysis.js';

const token = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), n => n.toString(16).padStart(2, '0')).join('');
const error = (message, status = 400) => { throw json({error: message}, status); };
const savedDevice = d => Object.fromEntries(['id', 'name', 'sector', 'camera', 'mic', 'roi', 'revision'].map(k => [k, d[k]]));

async function binary(request, maximum) {
  if (!request.body) error('Empty upload');
  if (Number(request.headers.get('content-length')) > maximum) error('Upload too large', 413);
  const reader = request.body.getReader(), chunks = [];
  let size = 0;
  try {
    for (;;) {
      const {value, done} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maximum) { await reader.cancel(); error('Upload too large', 413); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

export class SensorRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.devices = new Map(); this.frames = new Map(); this.frameExpiry = new Map(); this.clients = new Set();
    this.tracks = []; this.nextTrack = 1; this.sequence = 0;
    this.loaded = ctx.blockConcurrencyWhile(async () => {
      this.room = await ctx.storage.get('room');
      for (const d of await ctx.storage.get('devices') ?? []) this.devices.set(d.id, {...d, lastSeen: 0, history: []});
    });
  }
  authorize(request, roles) {
    const supplied = request.headers.get('authorization')?.replace(/^Bearer /, '');
    if (!supplied || !roles.some(role => this.room[role + 'Token'] === supplied)) error('Room key is missing or invalid', 401);
  }
  saveDevices() { return this.ctx.storage.put('devices', [...this.devices.values()].map(savedDevice)); }
  discardFrame(id) {
    clearTimeout(this.frameExpiry.get(id)); this.frameExpiry.delete(id); this.frames.delete(id);
  }
  updateTracks(now = Date.now()) {
    const result = trackPeople(this.tracks, observations([...this.devices.values()], now), this.nextTrack, now);
    this.tracks = result.tracks; this.nextTrack = result.nextId;
  }
  snapshot() {
    const now = Date.now(), devices = [...this.devices.values()];
    for (const [id, frame] of this.frames) if (now - frame.at > 8000) this.discardFrame(id);
    const sound = soundField(devices, now);
    return {
      type: 'sensors', schemaVersion: 1, room: this.room.code, sequence: ++this.sequence, serverTime: now,
      expiresAt: this.room.expiresAt, closed: Boolean(this.room.closed || now > this.room.expiresAt),
      vision: {online: Boolean(this.worker && now - this.worker.at < 8000), model: this.worker?.model ?? 'YOLO11n', at: this.worker?.at ?? null, error: this.worker?.error ?? ''},
      people: this.tracks.filter(t => now - t.at <= VISION_TTL).map(t => ({id: t.id, x: +t.x.toFixed(2), y: +t.y.toFixed(2), confidence: +t.score.toFixed(3), cameras: t.cameras, seenAt: t.at})),
      devices: devices.map(d => ({
        id: d.id, name: d.name, sector: d.sector, camera: d.camera, mic: d.mic, online: now - d.lastSeen < 6500,
        seenAt: d.lastSeen, calibrated: Boolean(d.roi), corners: d.roi?.points ?? [], revision: d.revision,
        frameAt: this.frames.get(d.id)?.at ?? null, frameId: this.frames.get(d.id)?.id ?? null,
        detections: d.vision && now - d.vision.at < VISION_TTL ? d.vision.detections : [],
        vision: d.vision ? {
          processedAt: d.vision.receivedAt, frameAt: d.vision.at, fresh: now - d.vision.at < VISION_TTL,
          detected: d.vision.detections.length, inside: observations([d], now).length,
          framesProcessed: d.framesProcessed ?? 0,
        } : null,
        frameWidth: this.frames.get(d.id)?.width ?? null, frameHeight: this.frames.get(d.id)?.height ?? null,
        inferenceMs: d.vision?.inferenceMs ?? null,
        audio: d.audio && now - d.audio.at < AUDIO_TTL ? {
          db: +d.audio.db.toFixed(1), baseline: +d.audio.baseline.toFixed(1), excess: +d.audio.excess.toFixed(1),
          level: 1 + [6, 12, 20, 28].filter(t => d.audio.excess >= t).length,
          calibrated: d.audio.calibrated, calibrating: d.audio.calibrating, clipped: d.audio.clipped, at: d.audio.at,
        } : null,
      })), ...sound,
    };
  }
  publish() {
    if (!this.clients.size) return;
    const packet = this.snapshot();
    for (const client of [...this.clients]) { client.send(packet); if (packet.closed) client.close(); }
  }
  async fetch(request) {
    try {
      await this.loaded;
      const url = new URL(request.url), path = url.pathname, now = Date.now();
      if (path === '/api/sensors/rooms' && request.method === 'POST') {
        if (this.room) return json({error: 'Room exists'}, 409);
        const code = url.searchParams.get('code');
        this.room = {code, createdAt: now, expiresAt: now + ROOM_TTL, ownerToken: token(), publishToken: token(), viewerToken: token()};
        await this.ctx.storage.put('room', this.room);
        return json({...this.room}, 201);
      }
      if (!this.room) return json({error: 'Demo room not found'}, 404);
      if (this.room.closed || now > this.room.expiresAt) return json({error: 'Demo room has ended'}, 410);
      const endpoint = path.split('/').slice(4), verb = request.method;
      if (endpoint[0] === 'state' || endpoint[0] === 'events') {
        if (verb !== 'GET') error('Use GET', 405);
        this.authorize(request, ['owner', 'viewer', 'publish']);
        if (endpoint[0] === 'state') return json(this.snapshot());
        return streamEvents((send, close) => {
          const client = {send, close}; this.clients.add(client); send(this.snapshot());
          if (!this.timer) this.timer = setInterval(() => this.publish(), 1000);
          return () => {
            this.clients.delete(client);
            if (!this.clients.size) { clearInterval(this.timer); this.timer = null; }
          };
        });
      }
      if (!endpoint.length && verb === 'DELETE') {
        this.authorize(request, ['owner']); this.room.closed = true;
        for (const id of [...this.frames.keys()]) this.discardFrame(id);
        this.devices.clear(); this.tracks = [];
        await this.ctx.storage.put('room', this.room); await this.ctx.storage.delete('devices');
        this.publish(); return json({ok: true});
      }
      if (endpoint[0] === 'vision') {
        this.authorize(request, ['owner']);
        if (endpoint[1] === 'jobs' && verb === 'GET') {
          const jobs = [...this.frames.values()].filter(f => now - f.at < 6000).map(f => ({
            deviceId: f.deviceId, frameId: f.id, sequence: f.sequence, width: f.width, height: f.height,
            receivedAt: f.at, revision: f.revision,
          }));
          return json({jobs, serverTime: now});
        }
        if (endpoint[1] === 'heartbeat' && verb === 'POST') {
          const data = await readJson(request);
          this.worker = {at: now, model: String(data.model ?? 'YOLO11n').slice(0, 64), error: String(data.error ?? '').slice(0, 180)};
          this.publish(); return json({ok: true});
        }
        if (endpoint[1] === 'results' && verb === 'POST') {
          const data = await readJson(request), d = this.devices.get(data.deviceId);
          const frame = d?.history?.find(f => f.id === data.frameId);
          if (!d || !frame || now - frame.at > 8000 || frame.revision !== d.revision || (d.vision && frame.at <= d.vision.at)) return json({error: 'Obsolete frame'}, 409);
          if (!validDetections(data.detections) || !Number.isFinite(data.inferenceMs) || data.inferenceMs < 0 || data.inferenceMs > 120000) error('Invalid detections');
          d.vision = {at: frame.at, receivedAt: now, detections: data.detections, inferenceMs: Math.round(data.inferenceMs)};
          d.framesProcessed = (d.framesProcessed ?? 0) + 1;
          this.worker = {at: now, model: String(data.model ?? 'YOLO11n').slice(0, 64), error: ''};
          this.updateTracks(now); this.publish(); return json({ok: true, people: this.snapshot().people.length});
        }
        return json({error: 'Unknown vision endpoint'}, 404);
      }
      if (endpoint[0] !== 'devices') return json({error: 'Unknown sensor endpoint'}, 404);
      if (endpoint.length === 1 && verb === 'POST') {
        this.authorize(request, ['owner', 'publish']);
        const data = await readJson(request);
        if (!Number.isInteger(data.sector) || data.sector < 0 || data.sector > 7 || typeof data.camera !== 'boolean' || typeof data.mic !== 'boolean' || (!data.camera && !data.mic)) error('Choose camera or microphone and a sector');
        if (this.devices.size >= 8) {
          const stale = [...this.devices.values()].filter(d => now - d.lastSeen > 15000).sort((a, b) => a.lastSeen - b.lastSeen)[0];
          if (!stale) return json({error: 'This demo supports eight devices'}, 409);
          this.devices.delete(stale.id); this.discardFrame(stale.id);
        }
        const d = {id: crypto.randomUUID(), name: String(data.name ?? 'Утас').trim().slice(0, 40) || 'Утас',
          sector: data.sector, camera: data.camera, mic: data.mic, revision: 0, roi: null, lastSeen: now, history: []};
        this.devices.set(d.id, d); await this.saveDevices(); this.publish();
        return json({id: d.id}, 201);
      }
      const device = this.devices.get(endpoint[1]);
      if (!device) return json({error: 'Device not found; reconnect the phone'}, 404);
      if (endpoint[2] === 'frame' && verb === 'GET') {
        this.authorize(request, ['owner']);
        const frame = this.frames.get(device.id);
        if (!frame || frame.id !== url.searchParams.get('id') || now - frame.at > 8000) return json({error: 'Frame expired'}, 409);
        return new Response(frame.bytes, {headers: {'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store'}});
      }
      this.authorize(request, ['owner', 'publish']);
      if (endpoint.length === 2 && verb === 'DELETE') {
        this.devices.delete(device.id); this.discardFrame(device.id); this.updateTracks(now);
        await this.saveDevices(); this.publish(); return json({ok: true});
      }
      if (endpoint[2] === 'config' && verb === 'POST') {
        const data = await readJson(request);
        if (data.resetCalibration === true) {
          device.roi = null; device.revision++; device.vision = null; device.history = []; this.discardFrame(device.id); this.tracks = [];
        }
        if (data.corners) {
          try { device.roi = calibration(data.corners); } catch (e) { error(e.message); }
          device.revision++; device.vision = null; device.history = []; this.discardFrame(device.id);
          // A recalibration starts a new geometric reference, so discard old tracks.
          this.tracks = [];
        }
        if (data.sector !== undefined) {
          if (!Number.isInteger(data.sector) || data.sector < 0 || data.sector > 7) error('Invalid sector');
          device.sector = data.sector;
        }
        if (data.calibrateAudio === true) device.audio = null;
        device.lastSeen = now; await this.saveDevices(); this.publish(); return json({ok: true});
      }
      if (endpoint[2] === 'frame' && verb === 'PUT') {
        if (!device.camera) error('Camera is disabled', 409);
        if (request.headers.get('content-type') !== 'image/jpeg') error('Use JPEG frames', 415);
        if (device.lastFrameAt && now - device.lastFrameAt < 350) return json({error: 'Frame rate is limited to two per second'}, 429, {'Retry-After': '1'});
        const sequence = Number(url.searchParams.get('seq')), width = Number(url.searchParams.get('w')), height = Number(url.searchParams.get('h'));
        if (!Number.isSafeInteger(sequence) || sequence < 1 || sequence <= (device.frameSequence ?? 0) || !Number.isInteger(width) || !Number.isInteger(height) || width < 32 || width > 960 || height < 32 || height > 960) error('Invalid frame metadata');
        const bytes = await binary(request, 250000);
        if (bytes.length < 4 || bytes[0] !== 255 || bytes[1] !== 216 || bytes.at(-2) !== 255 || bytes.at(-1) !== 217) error('Invalid JPEG');
        // Recheck after asynchronous body reads: a later upload may already have won.
        if (sequence <= (device.frameSequence ?? 0)) return json({error: 'Obsolete frame'}, 409);
        const frame = {id: crypto.randomUUID(), deviceId: device.id, sequence, width, height, at: now, revision: device.revision};
        device.frameSequence = sequence; device.lastSeen = device.lastFrameAt = now;
        device.history = [...device.history.filter(f => now - f.at < 8000), frame].slice(-12);
        this.discardFrame(device.id); this.frames.set(device.id, {...frame, bytes});
        this.frameExpiry.set(device.id, setTimeout(() => { this.discardFrame(device.id); this.publish(); }, 8000));
        this.publish(); return json({ok: true, frameId: frame.id}, 202);
      }
      if (endpoint[2] === 'audio' && verb === 'PUT') {
        if (!device.mic) error('Microphone is disabled', 409);
        if (request.headers.get('content-type') !== 'application/octet-stream') error('Use PCM samples', 415);
        if (device.lastAudioAt && now - device.lastAudioAt < 150) return json({error: 'Audio rate exceeded'}, 429);
        const sequence = Number(url.searchParams.get('seq'));
        if (!Number.isSafeInteger(sequence) || sequence < 1 || sequence <= (device.audioSequence ?? 0)) error('Invalid audio sequence');
        const bytes = await binary(request, 32000);
        let measured; try { measured = pcmLevel(bytes.buffer); } catch (e) { error(e.message); }
        if (sequence <= (device.audioSequence ?? 0)) return json({error: 'Obsolete audio'}, 409);
        device.audioSequence = sequence; device.lastSeen = device.lastAudioAt = now;
        device.audio = audioMeasurement(device.audio, measured, now, url.searchParams.get('calibrate') === '1');
        this.publish(); return json({ok: true, db: device.audio.db, calibrated: device.audio.calibrated});
      }
      return json({error: 'Method or endpoint not found'}, 404);
    } catch (e) {
      if (e instanceof Response) return e;
      console.error('Sensor room request failed', e.message);
      return json({error: 'Sensor server error'}, 500);
    }
  }
}
