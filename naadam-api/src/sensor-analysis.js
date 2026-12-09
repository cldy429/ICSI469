export const SECTORS = ['Зүүн', 'Зүүн дээд', 'Дээд', 'Баруун дээд', 'Баруун', 'Баруун доод', 'Доод', 'Зүүн доод'];
export const AUDIO_TTL = 3500;
export const VISION_TTL = 4000;
export const ROOM_TTL = 2 * 60 * 60 * 1000;
export const clamp = (n, low, high) => Math.max(low, Math.min(high, n));

// Raw signed 16-bit little-endian samples arrive from the phone. Remove DC bias
// before measuring energy; dBFS is digital level, not a calibrated sound-pressure dB.
export function pcmLevel(buffer) {
  if (!buffer.byteLength || buffer.byteLength % 2 || buffer.byteLength > 32000) throw new Error('Invalid PCM chunk');
  const view = new DataView(buffer), n = buffer.byteLength / 2;
  let sum = 0, square = 0, peak = 0;
  for (let i = 0; i < n; i++) {
    const x = view.getInt16(i * 2, true) / 32768;
    sum += x; square += x * x; peak = Math.max(peak, Math.abs(x));
  }
  const rms = Math.sqrt(Math.max(0, square / n - (sum / n) ** 2));
  return {rms, peak, db: Math.max(-100, 20 * Math.log10(Math.max(rms, 1e-5))), clipped: peak > .985};
}

export function audioMeasurement(previous, measured, now, calibrating = false) {
  const samples = calibrating ? [...(previous?.calibration ?? []), measured.db].slice(-12) : previous?.calibration ?? [];
  let baseline = previous?.baseline ?? -60;
  if (calibrating && samples.length >= 3) {
    const sorted = [...samples].sort((a, b) => a - b);
    baseline = clamp(sorted[Math.floor(sorted.length / 2)], -85, -20);
  }
  const excess = Math.max(0, measured.db - baseline);
  const old = previous?.at && now - previous.at < AUDIO_TTL ? previous.excess : excess;
  const smooth = old + (excess - old) * (excess > old ? .75 : .35);
  return {...measured, at: now, baseline, excess: calibrating ? 0 : smooth,
    calibration: samples, calibrated: samples.length >= 3, calibrating};
}

export function soundField(devices, now) {
  const sectors = SECTORS.map((name, id) => {
    const microphones = devices.filter(d => d.sector === id && d.audio?.calibrated && now - d.audio.at <= AUDIO_TTL && !d.audio.calibrating);
    const excess = microphones.length ? Math.max(...microphones.map(d => d.audio.excess)) : 0;
    const level = !microphones.length ? 0 : 1 + [6, 12, 20, 28].filter(t => excess >= t).length;
    return {id, name, level, intensity: clamp(excess / 35, 0, 1), excess: +excess.toFixed(1), microphones: microphones.length};
  });
  const ordered = sectors.filter(s => s.microphones).sort((a, b) => b.excess - a.excess);
  const first = ordered[0], second = ordered[1];
  // Require two live sides to compare. A disconnected or silent sensor must not
  // make the remaining microphone appear to win a left/right comparison.
  const dominant = first && second && first.excess >= 6 && first.excess - second.excess >= 4 ? first.id : null;
  return {sectors, dominant, compared: ordered.length};
}

function solve(matrix) {
  const a = matrix.map(row => [...row]), n = a.length;
  for (let c = 0; c < n; c++) {
    let pivot = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[pivot][c])) pivot = r;
    if (Math.abs(a[pivot][c]) < 1e-9) throw new Error('Degenerate calibration');
    [a[c], a[pivot]] = [a[pivot], a[c]];
    const divisor = a[c][c];
    for (let j = c; j <= n; j++) a[c][j] /= divisor;
    for (let r = 0; r < n; r++) if (r !== c) {
      const factor = a[r][c];
      for (let j = c; j <= n; j++) a[r][j] -= factor * a[c][j];
    }
  }
  return a.map((row, i) => row[n]);
}

export function calibration(points) {
  if (!Array.isArray(points) || points.length !== 4 || points.some(p => !Array.isArray(p) || p.length !== 2
    || p.some(n => !Number.isFinite(n) || n < 0 || n > 1))) throw new Error('Select four valid corners');
  const crosses = points.map((a, i) => {
    const b = points[(i + 1) % 4], c = points[(i + 2) % 4];
    return (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
  });
  const area = Math.abs(points.reduce((sum, p, i) => sum + p[0] * points[(i + 1) % 4][1] - p[1] * points[(i + 1) % 4][0], 0)) / 2;
  if (area < .015 || crosses.some(c => Math.abs(c) < 1e-5) || crosses.some(c => Math.sign(c) !== Math.sign(crosses[0]))) throw new Error('Corners must form a convex field');
  const target = [[0, 0], [100, 0], [100, 100], [0, 100]], matrix = [];
  points.forEach(([x, y], i) => {
    const [u, v] = target[i];
    matrix.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  });
  return {points, h: solve(matrix)};
}

export function project(h, x, y) {
  const z = h[6] * x + h[7] * y + 1;
  if (Math.abs(z) < 1e-8) return null;
  const u = (h[0] * x + h[1] * y + h[2]) / z, v = (h[3] * x + h[4] * y + h[5]) / z;
  return Number.isFinite(u) && Number.isFinite(v) && u >= -1e-6 && u <= 100 + 1e-6 && v >= -1e-6 && v <= 100 + 1e-6
    ? {x: clamp(u, 0, 100), y: clamp(v, 0, 100)} : null;
}

export function validDetections(items) {
  return Array.isArray(items) && items.length <= 32 && items.every(d => d && [d.x1, d.x2, d.y1, d.y2, d.score].every(Number.isFinite)
    && d.x1 >= 0 && d.y1 >= 0 && d.x2 <= 1 && d.y2 <= 1 && d.x2 > d.x1 && d.y2 > d.y1 && d.score >= .25 && d.score <= 1);
}

export function observations(devices, now) {
  const clusters = [];
  for (const device of devices) {
    if (!device.roi || !device.vision || now - device.vision.at > VISION_TTL) continue;
    for (const box of device.vision.detections) {
      const point = project(device.roi.h, (box.x1 + box.x2) / 2, box.y2);
      if (!point) continue;
      const close = clusters.filter(c => !c.cameras.includes(device.id) && Math.hypot(c.x - point.x, c.y - point.y) < 8)
        .sort((a, b) => Math.hypot(a.x - point.x, a.y - point.y) - Math.hypot(b.x - point.x, b.y - point.y))[0];
      if (close) {
        const weight = close.weight + box.score;
        close.x = (close.x * close.weight + point.x * box.score) / weight;
        close.y = (close.y * close.weight + point.y * box.score) / weight;
        close.weight = weight; close.score = Math.max(close.score, box.score); close.at = Math.max(close.at, device.vision.at); close.cameras.push(device.id);
      } else clusters.push({...point, weight: box.score, score: box.score, cameras: [device.id], at: device.vision.at});
    }
  }
  return clusters;
}

// Anonymous short-lived geometric tracks. No face/name recognition is attempted.
export function trackPeople(previous, points, nextId, now) {
  const tracks = previous.filter(t => now - t.at <= VISION_TTL), candidates = [];
  tracks.forEach((t, ti) => points.forEach((p, pi) => {
    const dt = Math.min(1, Math.max(0, (p.at - t.at) / 1000));
    const distance = Math.hypot(t.x + (t.vx ?? 0) * dt - p.x, t.y + (t.vy ?? 0) * dt - p.y);
    if (distance < 22) candidates.push({ti, pi, distance});
  }));
  candidates.sort((a, b) => a.distance - b.distance);
  const usedTracks = new Set(), usedPoints = new Set(), result = [];
  for (const {ti, pi} of candidates) {
    if (usedTracks.has(ti) || usedPoints.has(pi)) continue;
    usedTracks.add(ti); usedPoints.add(pi);
    const t = tracks[ti], p = points[pi], dt = Math.max(.15, (p.at - t.at) / 1000);
    result.push({...p, id: t.id, vx: clamp((p.x - t.x) / dt, -25, 25), vy: clamp((p.y - t.y) / dt, -25, 25)});
  }
  points.forEach((p, i) => { if (!usedPoints.has(i) && result.length < 32) result.push({...p, id: nextId++, vx: 0, vy: 0}); });
  tracks.forEach((t, i) => { if (!usedTracks.has(i) && now - t.at <= 2000 && result.length < 32) result.push(t); });
  return {tracks: result, nextId};
}
