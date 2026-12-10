import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cameraDiagnostic} from '../public/js/camera-diagnostics.js';
const now = 10000;
const camera = {camera: true, frameAt: 9500, calibrated: true};

test('an online detector is not reported as analyzing a camera until frames and results arrive', () => {
  assert.equal(cameraDiagnostic({...camera, frameAt: null}, true, now).state, 'no-frame');
  assert.equal(cameraDiagnostic(camera, false, now).state, 'offline');
  assert.equal(cameraDiagnostic(camera, true, now).state, 'waiting');
});
test('zero model detections are distinguished from missing floor calibration and points outside the field', () => {
  const found = {...camera, vision: {fresh: true, detected: 2, inside: 2}};
  assert.equal(cameraDiagnostic({...found, vision: {fresh: true, detected: 0, inside: 0}}, true, now).state, 'empty');
  assert.equal(cameraDiagnostic({...found, calibrated: false}, true, now).state, 'uncalibrated');
  assert.equal(cameraDiagnostic({...found, vision: {...found.vision, inside: 0}}, true, now).state, 'outside');
  assert.equal(cameraDiagnostic(found, true, now).state, 'mapped');
});
test('old results and inactive cameras never appear as a successful current detection', () => {
  const stale = {...camera, vision: {fresh: false, detected: 2, inside: 0}};
  assert.equal(cameraDiagnostic(stale, true, now).state, 'stale');
  assert.equal(cameraDiagnostic({...stale, frameAt: 1000}, true, now).state, 'no-frame');
  assert.equal(cameraDiagnostic({...camera, camera: false}, true, now).state, 'off');
});
