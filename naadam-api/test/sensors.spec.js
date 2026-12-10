import {describe, it, expect} from 'vitest';
import {SELF} from 'cloudflare:test';
import {pcmLevel, audioMeasurement, soundField, calibration, project, trackPeople, observations, validDetections} from '../src/sensor-analysis.js';

const origin = 'https://example.com';
const request = (path, key, method = 'GET', body, type = 'application/json') => SELF.fetch(origin + path, {
  method, headers: {...(key ? {Authorization: 'Bearer ' + key} : {}), ...(body === undefined ? {} : {'Content-Type': type})},
  body: body === undefined ? undefined : type === 'application/json' ? JSON.stringify(body) : body,
});
const newRoom = async () => {
  const response = await request('/api/sensors/rooms', null, 'POST');
  expect(response.status).toBe(201); return response.json();
};
function pcm(amplitude = .1, bias = 0) {
  const buffer = new ArrayBuffer(8000), view = new DataView(buffer);
  for (let i = 0; i < 4000; i++) view.setInt16(i * 2, Math.round((bias + amplitude * Math.sin(i * .3)) * 32767), true);
  return buffer;
}
const corners = [[0, 0], [1, 0], [1, 1], [0, 1]];
const boxes = [{x1: .2, x2: .4, y1: .1, y2: .8, score: .9}];

describe('sensor analysis', () => {
  it('computes actual PCM energy after removing DC offset, and rejects invalid samples', () => {
    const a = pcmLevel(pcm(.1)), biased = pcmLevel(pcm(.1, .2)), quiet = pcmLevel(pcm(.001));
    expect(Math.abs(a.db - biased.db)).toBeLessThan(.1);
    expect(a.db - quiet.db).toBeGreaterThan(39);
    expect(pcmLevel(new ArrayBuffer(8000)).db).toBe(-100);
    expect(() => pcmLevel(new ArrayBuffer(3))).toThrow();
  });
  it('calibrates each microphone, compares live sectors and clears stale/no-comparison dominance', () => {
    let audio;
    for (let i = 0; i < 6; i++) audio = audioMeasurement(audio, pcmLevel(pcm(.001)), 1000 + i * 500, true);
    expect(audio.calibrated).toBe(true);
    const left = audioMeasurement(audio, pcmLevel(pcm(.1)), 4100);
    const right = audioMeasurement(audio, pcmLevel(pcm(.001)), 4100);
    const devices = [{sector: 0, audio: left}, {sector: 4, audio: right}];
    expect(soundField(devices, 4100).dominant).toBe(0);
    expect(soundField(devices, 4100).sectors[0].level).toBe(5);
    expect(soundField([devices[0]], 4100).dominant).toBeNull();
    expect(soundField([{sector: 0, audio: {...left, calibrated: false}}, devices[1]], 4100).dominant).toBeNull();
    expect(soundField(devices, 9000).sectors.every(s => s.level === 0)).toBe(true);
    expect(soundField(devices, 9000).dominant).toBeNull();
  });
  it('maps four perspective corners, accepts opposite camera orientation and rejects crossed/degenerate fields', () => {
    const points = [[.2, .1], [.8, .2], [.95, .9], [.05, .95]], map = calibration(points);
    points.forEach((p, i) => {
      const expected = corners[i].map(n => n * 100), result = project(map.h, ...p);
      // Numerical noise at an exact edge is addressed by the mapper tolerance.
      expect(result?.x).toBeCloseTo(expected[0], 4); expect(result?.y).toBeCloseTo(expected[1], 4);
    });
    const reverse = calibration([[1, 1], [0, 1], [0, 0], [1, 0]]);
    expect(project(reverse.h, .25, .25)).toEqual({x: 75, y: 75});
    expect(() => calibration([[0, 0], [1, 1], [1, 0], [0, 1]])).toThrow();
    expect(() => calibration([[0, 0], [.001, 0], [.001, .001], [0, .001]])).toThrow();
  });
  it('fuses matching calibrated cameras without merging two people from the same camera, tracks IDs and expires people', () => {
    const roi = calibration(corners);
    const a = {id: 'a', roi, vision: {at: 1000, detections: [...boxes, {x1: .4, x2: .6, y1: .1, y2: .8, score: .8}]}};
    const b = {id: 'b', roi, vision: {at: 1000, detections: boxes}};
    const points = observations([a, b], 1000); expect(points).toHaveLength(2); expect(points[0].cameras).toHaveLength(2);
    const first = trackPeople([], points, 1, 1000);
    const next = trackPeople(first.tracks, points.map(p => ({...p, x: p.x + 2, at: 1500})), first.nextId, 1500);
    expect(next.tracks.map(p => p.id)).toEqual(first.tracks.map(p => p.id));
    expect(trackPeople(next.tracks, [], next.nextId, 10000).tracks).toHaveLength(0);
    expect(observations([a, b], 10000)).toHaveLength(0);
    expect(validDetections([{...boxes[0], x2: .1}])).toBe(false);
  });
});

describe('authenticated phone demo API', () => {
  it('creates distinct capabilities and does not expose keys in snapshots or allow viewers to ingest', async () => {
    const room = await newRoom(), root = '/api/sensors/' + room.code;
    expect(room.code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    expect(room.ownerToken).toHaveLength(48); expect(room.viewerToken).not.toBe(room.publishToken);
    expect((await request(root + '/state')).status).toBe(401);
    const snapshot = await (await request(root + '/state', room.viewerToken)).json();
    expect(snapshot.devices).toEqual([]); expect(snapshot.people).toEqual([]);
    expect(JSON.stringify(snapshot)).not.toContain(room.ownerToken);
    expect(JSON.stringify(snapshot)).not.toContain(room.publishToken);
    expect((await request(root + '/devices', room.viewerToken, 'POST', {name: 'phone', sector: 0, camera: true, mic: true})).status).toBe(401);
    expect((await request(root + '/vision/jobs', room.publishToken)).status).toBe(401);
    await request(root, room.ownerToken, 'DELETE');
  });
  it('projects backend detector boxes, rejects obsolete/uncalibrated results and protects private JPEGs', async () => {
    const room = await newRoom(), root = '/api/sensors/' + room.code;
    const phone = await (await request(root + '/devices', room.publishToken, 'POST', {name: 'Камер', sector: 0, camera: true, mic: false})).json();
    expect((await request(root + '/devices/' + phone.id + '/config', room.publishToken, 'POST', {corners})).status).toBe(200);
    const jpeg = new Uint8Array([255, 216, 1, 2, 255, 217]);
    const upload = await request(root + '/devices/' + phone.id + '/frame?seq=1&w=640&h=480', room.publishToken, 'PUT', jpeg, 'image/jpeg');
    expect(upload.status).toBe(202); const {frameId} = await upload.json();
    const path = root + '/devices/' + phone.id + '/frame?id=' + frameId;
    expect((await request(path, room.viewerToken)).status).toBe(401);
    expect((await request(path, room.ownerToken)).status).toBe(200);
    const result = {deviceId: phone.id, frameId, detections: boxes, inferenceMs: 120, model: 'YOLO11n'};
    expect((await request(root + '/vision/results', room.ownerToken, 'POST', result)).status).toBe(200);
    const snapshot = await (await request(root + '/state', room.viewerToken)).json();
    expect(snapshot.people).toHaveLength(1); expect(snapshot.people[0]).toMatchObject({x: 30, y: 80});
    expect(snapshot.devices[0].vision).toMatchObject({detected: 1, inside: 1, fresh: true, framesProcessed: 1});
    expect(snapshot.devices[0].vision.processedAt).toBeGreaterThan(0);
    expect(snapshot.vision.online).toBe(true);
    expect((await request(root + '/vision/results', room.ownerToken, 'POST', result)).status).toBe(409);
    await request(root + '/devices/' + phone.id + '/config', room.publishToken, 'POST', {resetCalibration: true});
    expect((await request(root + '/vision/results', room.ownerToken, 'POST', result)).status).toBe(409);
    const reset = await (await request(root + '/state', room.ownerToken)).json();
    expect(reset.people).toEqual([]); expect(reset.devices[0].calibrated).toBe(false);
    await request(root, room.ownerToken, 'DELETE');
  });
  it('distinguishes a connected detector, an analyzed frame with zero people and a detected person without floor calibration', async () => {
    const room = await newRoom(), root = '/api/sensors/' + room.code;
    const ids = [];
    for (let i = 0; i < 2; i++) ids.push((await (await request(root + '/devices', room.publishToken, 'POST', {name: 'Камер ' + i, sector: i, camera: true, mic: false})).json()).id);
    await request(root + '/vision/heartbeat', room.ownerToken, 'POST', {model: 'YOLO11n'});
    const waiting = await (await request(root + '/state', room.viewerToken)).json();
    expect(waiting.vision.online).toBe(true); expect(waiting.devices.every(d => d.vision === null)).toBe(true);
    const jpeg = new Uint8Array([255, 216, 1, 2, 255, 217]);
    for (let i = 0; i < ids.length; i++) {
      const frame = await (await request(root + '/devices/' + ids[i] + '/frame?seq=1&w=960&h=720', room.publishToken, 'PUT', jpeg, 'image/jpeg')).json();
      expect((await request(root + '/vision/results', room.ownerToken, 'POST', {deviceId: ids[i], frameId: frame.frameId, detections: i ? boxes : [], inferenceMs: 80})).status).toBe(200);
    }
    const snapshot = await (await request(root + '/state', room.viewerToken)).json();
    expect(snapshot.devices[0].vision).toMatchObject({detected: 0, inside: 0, framesProcessed: 1, fresh: true});
    expect(snapshot.devices[1].vision).toMatchObject({detected: 1, inside: 0, framesProcessed: 1, fresh: true});
    expect(snapshot.devices[1].calibrated).toBe(false);
    expect(snapshot.devices[0]).toMatchObject({frameWidth: 960, frameHeight: 720});
    expect(snapshot.people).toEqual([]);
    await request(root, room.ownerToken, 'DELETE');
  });
  it('processes two raw microphone streams, changes loud side and ends ingestion when the room closes', async () => {
    const room = await newRoom(), root = '/api/sensors/' + room.code, ids = [];
    for (const sector of [0, 4]) ids.push((await (await request(root + '/devices', room.publishToken, 'POST', {name: 'Утас', sector, camera: false, mic: true})).json()).id);
    const loud = pcm(.1), quiet = pcm(.001);
    for (let sequence = 1; sequence <= 3; sequence++) {
      for (const id of ids) expect((await request(root + '/devices/' + id + '/audio?seq=' + sequence + '&calibrate=1', room.publishToken, 'PUT', quiet, 'application/octet-stream')).status).toBe(200);
      await new Promise(resolve => setTimeout(resolve, 200));
    }
    for (let i = 0; i < ids.length; i++) expect((await request(root + '/devices/' + ids[i] + '/audio?seq=4', room.publishToken, 'PUT', i ? quiet : loud, 'application/octet-stream')).status).toBe(200);
    const snapshot = await (await request(root + '/state', room.viewerToken)).json();
    expect(snapshot.dominant).toBe(0); expect(snapshot.sectors[0].level).toBe(5); expect(snapshot.sectors[4].level).toBe(1);
    const stream = await request(root + '/events', room.viewerToken), reader = stream.body.getReader();
    const first = new TextDecoder().decode((await reader.read()).value);
    expect(first).toContain('"type":"sensors"'); await reader.cancel();
    expect((await request(root, room.publishToken, 'DELETE')).status).toBe(401);
    expect((await request(root, room.ownerToken, 'DELETE')).status).toBe(200);
    expect((await request(root + '/state', room.viewerToken)).status).toBe(410);
    expect((await request(root + '/devices/' + ids[0] + '/audio?seq=5', room.publishToken, 'PUT', loud, 'application/octet-stream')).status).toBe(410);
  });
  it('bounds devices, validates uploads and calibration without mutating other sport demos', async () => {
    const room = await newRoom(), root = '/api/sensors/' + room.code; let phone;
    for (let i = 0; i < 8; i++) {
      const response = await request(root + '/devices', room.publishToken, 'POST', {name: 'Утас ' + i, sector: i, camera: true, mic: true});
      expect(response.status).toBe(201); phone = await response.json();
    }
    expect((await request(root + '/devices', room.publishToken, 'POST', {sector: 0, camera: true, mic: true})).status).toBe(409);
    expect((await request(root + '/devices/' + phone.id + '/config', room.publishToken, 'POST', {corners: [[0, 0], [1, 1], [1, 0], [0, 1]]})).status).toBe(400);
    expect((await request(root + '/devices/' + phone.id + '/frame?seq=1&w=640&h=480', room.publishToken, 'PUT', new Uint8Array(250001), 'image/jpeg')).status).toBe(413);
    expect((await request(root + '/devices/' + phone.id + '/audio?seq=1', room.publishToken, 'PUT', new Uint8Array(3), 'application/octet-stream')).status).toBe(400);
    expect((await SELF.fetch(origin + '/api/health')).status).toBe(200);
    await request(root, room.ownerToken, 'DELETE');
  });
});
