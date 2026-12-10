import qrcode from '../vendor/qrcode.mjs';
import {spectatorClothes, spectatorFace} from './spectators.js';
import {cameraDiagnostic} from './camera-diagnostics.js';
import {encodeCameraFrame} from './camera-frame.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const sectors = ['Зүүн', 'Зүүн дээд', 'Дээд', 'Баруун дээд', 'Баруун', 'Баруун доод', 'Доод', 'Зүүн доод'];
const state = {room: null, key: '', owner: null, role: 'view', running: false, frameSequence: 0, audioSequence: 0, points: [], previews: new Map(), tracks: new Map()};
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const rootURL = () => '/api/sensors/' + state.room;
const authorized = () => ({Authorization: 'Bearer ' + state.key});
$('#sd-local-note').hidden = !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
function alert(message) { $('#sd-alert').textContent = message; $('#sd-alert').hidden = !message; }
function captureStatus(message, recording = false) { $('#sd-capture-status').textContent = message; $('#sd-capture-status').classList.toggle('recording', recording); }
async function api(path, options = {}) {
  const response = await fetch(rootURL() + path, {...options, headers: {...authorized(), ...options.headers}});
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    const error = new Error(data.error || 'Холболтын алдаа (' + response.status + ')'); error.status = response.status; throw error;
  }
  return response.status === 204 ? null : response.json();
}
const post = (path, data) => api(path, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data)});
async function copy(text, button) {
  try { await navigator.clipboard.writeText(text); const previous = button.textContent; button.textContent = 'Хууллаа ✓'; setTimeout(() => { button.textContent = previous; }, 1500); }
  catch { alert('Хуулах боломжгүй байна. Командын текстийг сонгон хуулна уу.'); }
}
function joinURL(role, key, sector = 0, name = '') {
  const url = new URL('./sensors.html', location.href);
  url.hash = new URLSearchParams({room: state.room, key, role, sector: String(sector), name}).toString();
  return url.href;
}

function makeField() {
  const point = (angle, rx, ry) => [500 + Math.cos(angle) * rx, 350 + Math.sin(angle) * ry];
  const sections = sectors.map((name, id) => {
    const angle = Math.PI + id * Math.PI / 4, from = angle - .37, to = angle + .37;
    const a = point(from, 475, 310), b = point(to, 475, 310), c = point(to, 380, 240), d = point(from, 380, 240);
    const label = point(angle, 428, 275);
    const fans = [-.17, 0, .17].map((offset, index) => {
      const [x, y] = point(angle + offset, 394, 253);
      const person = id * 3 + index;
      return '<g class="sd-fan" transform="translate(' + x + ' ' + y + ')"><g transform="scale(.7)" style="--fan-shirt:' + ['#a76752', '#6e9b9b', '#b29864'][index] + ';--fan-skin:#e9c39e">' + spectatorClothes(person) + '<path class="sd-arm" d="M-6 2l-8-9m20 9 8-9" stroke="var(--fan-shirt)" stroke-width="4" stroke-linecap="round" fill="none"/><g class="sd-fan-head">' + spectatorFace(person, 1.4) + '</g></g></g>';
    }).join('');
    return '<g class="sd-sector" data-sector="' + id + '"><path class="sd-sector-shape" d="M' + a + ' A475 310 0 0 1 ' + b + ' L' + c + ' A380 240 0 0 0 ' + d + 'Z"/><text class="sd-sector-name" x="' + label[0] + '" y="' + (label[1] - 7) + '">' + name + '</text><text class="sd-sector-value" x="' + label[0] + '" y="' + (label[1] + 16) + '">—</text>' + fans + '</g>';
  }).join('');
  $('#sd-field').innerHTML = '<svg viewBox="0 0 1000 700" aria-label="Талбай дээрх хүмүүс ба 8 хэсгийн дуу"><ellipse cx="500" cy="350" rx="490" ry="323" fill="#1a3531"/>' + sections +
    '<ellipse cx="500" cy="350" rx="365" ry="228" fill="#4d8354" stroke="#c4c997" stroke-width="3"/><ellipse cx="500" cy="350" rx="338" ry="205" fill="none" stroke="#d2d8ae" stroke-dasharray="5 10" opacity=".6"/><circle cx="500" cy="350" r="60" fill="none" stroke="#d2d8ae" opacity=".5"/><path d="M255 210H745V490H255Z" fill="none" stroke="#d9dbaf" opacity=".45" stroke-dasharray="3 8"/><g class="sd-corner-number"><text x="242" y="205">1</text><text x="748" y="205">2</text><text x="748" y="506">3</text><text x="242" y="506">4</text></g><text x="500" y="350" class="sd-empty-field" id="sd-map-empty">Камерын хэмжилтийг хүлээж байна</text><g id="sd-people"></g></svg>';
}
function drawField(packet) {
  for (const s of packet.sectors) {
    const group = $('#sd-field [data-sector="' + s.id + '"]');
    group.classList.toggle('online', s.microphones > 0);
    group.classList.toggle('loud', s.level >= 3);
    group.classList.toggle('dominant', packet.dominant === s.id);
    group.querySelector('.sd-sector-value').textContent = s.level ? s.level + ' / 5' : '—';
  }
  const ids = new Set(packet.people.map(p => p.id));
  for (const [id, node] of state.tracks) if (!ids.has(id)) { node.remove(); state.tracks.delete(id); }
  for (const person of packet.people) {
    let node = state.tracks.get(person.id);
    const entering = !node;
    if (!node) {
      node = document.createElementNS('http://www.w3.org/2000/svg', 'g'); node.classList.add('sd-track');
      node.style.transition = 'none';
      node.innerHTML = '<circle r="17"/><circle cy="-4" r="4.5" fill="#294d60" stroke="none"/><path d="M-8 9q0-11 8-11t8 11" fill="#294d60"/><text class="sd-track-label" y="35"></text>';
      $('#sd-people').append(node); state.tracks.set(person.id, node);
    }
    node.style.transform = 'translate(' + (255 + person.x * 4.9) + 'px,' + (210 + person.y * 2.8) + 'px)';
    if (entering) { node.getBoundingClientRect(); node.style.removeProperty('transition'); }
    node.querySelector('.sd-track-label').textContent = 'Хүн ' + person.id;
    node.setAttribute('aria-label', 'Хүн ' + person.id + ', X ' + person.x + ', Y ' + person.y);
  }
  $('#sd-map-empty').toggleAttribute('hidden', packet.people.length > 0);
}
function validPacket(packet) {
  return packet?.type === 'sensors' && packet.schemaVersion === 1 && packet.room === state.room
    && Array.isArray(packet.devices) && packet.devices.length <= 8 && Array.isArray(packet.people) && packet.people.length <= 32
    && packet.people.every(p => Number.isInteger(p.id) && [p.x, p.y].every(n => Number.isFinite(n) && n >= 0 && n <= 100))
    && Array.isArray(packet.sectors) && packet.sectors.length === 8;
}
function render(packet) {
  if (!validPacket(packet)) return;
  state.packet = packet;
  drawField(packet);
  if (packet.closed) {
    stopCapture(); $('#sd-people-count').textContent = '0'; $('#sd-mic-count').textContent = '0 / 8';
    $('#sd-camera-count').textContent = '0'; $('#sd-connection').textContent = 'Өрөө дууссан';
    $('#sd-live-status').classList.remove('live'); $('#sd-live-status').textContent = 'Дууссан';
    alert('Demo өрөө дууссан. Шинэ өрөө үүсгэнэ үү.'); return;
  }
  const live = packet.devices.filter(d => d.online), mics = packet.sectors.reduce((sum, s) => sum + s.microphones, 0);
  const cameras = live.filter(d => d.camera);
  const camera = cameras.find(d => d.vision?.detected > 0) ?? cameras[0];
  const diagnostic = camera ? cameraDiagnostic(camera, packet.vision.online, packet.serverTime) : null;
  $('#sd-people-count').textContent = packet.people.length;
  $('#sd-camera-count').textContent = live.filter(d => d.camera).length;
  $('#sd-mic-count').textContent = mics + ' / 8';
  $('#sd-live-status').textContent = live.length ? 'Хэмжиж байна' : 'Утас хүлээж байна';
  $('#sd-live-status').classList.toggle('live', live.length > 0);
  $('#sd-dominant').textContent = packet.dominant !== null ? sectors[packet.dominant] + ' талд дуу их байна'
    : packet.compared >= 2 ? 'Хоёр талын дуу ойролцоо' : packet.compared === 1 ? 'Харьцуулах өөр микрофон хүлээж байна' : 'Микрофонуудыг хүлээж байна';
  $('#sd-field-note').textContent = diagnostic?.detail ?? 'Утасны камерыг асаавал хүний байршил гарна.';
  $('#sd-vision-status').textContent = packet.vision.online ? 'YOLO сервер холбогдсон' : 'Сервер холбогдоогүй';
  $('#sd-vision-detail').textContent = packet.vision.error || (!packet.vision.online ? 'Компьютер дээр хүн таних серверийг эхлүүлнэ.'
    : diagnostic ? diagnostic.label + '. ' + diagnostic.detail : 'Сервер холбогдсон. Камер асаасан утасны кадр хүлээж байна.');
  $('#sd-devices').innerHTML = packet.devices.length ? packet.devices.map(d => {
    const level = d.audio?.level ?? 0;
    const status = cameraDiagnostic(d, packet.vision.online, packet.serverTime);
    return '<article class="sd-device-card ' + (d.online ? 'online' : '') + '"><b>' + esc(d.name) + '</b><p>' + sectors[d.sector] + ' · ' + (d.online ? 'Холбогдсон' : 'Тасарсан') + '</p><p>' +
      (d.camera ? 'Камер · ' + (d.calibrated ? 'Талбай заасан' : '4 булан заах хэрэгтэй') : 'Камер унтраалттай') + '</p>' +
      (d.camera ? '<p class="sd-camera-diagnosis" data-camera-state="' + status.state + '">' + esc(status.label) + '</p>' +
        (d.frameWidth ? '<p>Кадр ' + d.frameWidth + ' × ' + d.frameHeight + ' · ' + (d.vision?.framesProcessed ?? 0) + ' кадр шалгасан</p>' : '') : '') + '<div class="sd-level-bars" aria-hidden="true">' +
      [1, 2, 3, 4, 5].map(i => '<i style="--i:' + i + '" class="' + (d.audio && i <= level ? 'on' : '') + '"></i>').join('') + '</div><span class="sd-level-label">' +
      (d.audio ? level + ' / 5' : 'Дууны хэмжилт алга') + '</span><p>' + (d.audio ? Math.round(d.audio.db) + ' dBFS · Суурь ' + Math.round(d.audio.baseline) : '') +
      '</p><p>' + (d.audio?.clipped ? 'Дуу хэт өндөр байна' : d.audio?.calibrating ? 'Чимээгүй орчныг хэмжиж байна…' : d.audio?.calibrated ? 'Дууны суурь хэмжсэн' : d.mic ? 'Дууны сууриа хэмжүүлээрэй' : 'Микрофон унтраалттай') + '</p></article>';
  }).join('') : '<p class="sd-empty">QR уншуулж эхний утсаа холбоорой.</p>';
  const own = packet.devices.find(d => d.id === state.deviceId);
  if (state.running && own) {
    const status = cameraDiagnostic(own, packet.vision.online, packet.serverTime);
    $('#sd-camera-status').hidden = !own.camera;
    $('#sd-camera-status').dataset.state = status.state;
    $('#sd-camera-status').textContent = status.label + '. ' + status.detail;
    $('#sd-own-level').textContent = own.audio ? own.audio.level + ' / 5' : '—';
    $('#sd-own-meter').value = own.audio?.level ?? 0;
    if (!state.marking) state.points = own.corners;
    $('#sd-calibrate-status').textContent = own.audio?.calibrating ? 'Чимээгүй байгаарай. Орчны суурь түвшинг хэмжиж байна…'
      : own.audio?.calibrated ? 'Суурь түвшин хэмжигдсэн · Дуугаа нэмээд хоёр талыг харьцуулаарай.' : 'Асаах үед эхний 3 секунд чимээгүй байгаарай.';
    drawOverlay();
  }
  renderPreviews(packet);
}

async function streamRoom() {
  state.eventsAbort?.abort(); const controller = state.eventsAbort = new AbortController();
  let retry = 700;
  while (!controller.signal.aborted) {
    try {
      const response = await fetch(rootURL() + '/events', {headers: authorized(), signal: controller.signal});
      if (!response.ok) { if ([401, 404, 410].includes(response.status)) { alert(response.status === 410 ? 'Өрөөний хугацаа дууссан.' : 'Өрөөний холбоос эсвэл түлхүүр буруу байна.'); stopCapture(); break; } throw new Error('Stream failed'); }
      $('#sd-connection').textContent = 'Сервертэй холбогдсон'; retry = 700;
      const reader = response.body.getReader(), decoder = new TextDecoder(); let pending = '';
      try {
        while (!controller.signal.aborted) {
          const {value, done} = await reader.read(); if (done) break;
          pending += decoder.decode(value, {stream: true});
          let boundary;
          while ((boundary = pending.indexOf('\n\n')) >= 0) {
            const part = pending.slice(0, boundary); pending = pending.slice(boundary + 2);
            if (part.startsWith('data: ')) { try { const packet = JSON.parse(part.slice(6)); render(packet); if (packet.closed) controller.abort(); } catch {} }
          }
          if (pending.length > 100000) throw new Error('Invalid stream');
        }
      } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
    } catch (e) { if (controller.signal.aborted) break; }
    if (controller.signal.aborted) break;
    $('#sd-connection').textContent = 'Дахин холбогдож байна…'; await sleep(retry); retry = Math.min(5000, retry * 1.5);
  }
}
function showOwner() {
  if (!state.owner) return;
  $('#sd-owner').hidden = false; $('#sd-end').hidden = false; $('#sd-view-link').hidden = false; $('#sd-camera-previews').hidden = false;
  $('#sd-vision-command').textContent = 'npm run vision -- --base ' + location.origin + ' --room ' + state.room;
  $('#sd-qr-links').replaceChildren();
  for (const [index, sector] of [0, 4].entries()) {
    const url = joinURL('send', state.owner.publishToken, sector, 'Утас ' + (index + 1));
    const qr = qrcode(0, 'M'); qr.addData(url); qr.make();
    const card = document.createElement('div'); card.className = 'sd-qr-card';
    card.innerHTML = qr.createSvgTag({cellSize: 3, margin: 4, scalable: true}) + '<b>Утас ' + (index + 1) + ' · ' + sectors[sector] + '</b><button type="button" class="sd-small-button">Холбоос хуулах</button>';
    card.querySelector('button').onclick = event => copy(url, event.currentTarget);
    $('#sd-qr-links').append(card);
  }
}
function openRoom(room, key, role, owner = null) {
  state.room = room; state.key = key; state.role = role; state.owner = owner;
  document.body.dataset.role = role;
  $('#sd-lobby').hidden = true; $('#sd-session').hidden = false;
  $('#sd-room-code').textContent = room; $('#sd-role').textContent = role === 'send' ? 'Утас' : owner ? 'Удирдах дэлгэц' : 'Үзэгч';
  $('#sd-sender').hidden = role !== 'send'; showOwner(); streamRoom();
}
$('#sd-create').onclick = async () => {
  const button = $('#sd-create'); button.disabled = true; alert('');
  try {
    const response = await fetch('/api/sensors/rooms', {method: 'POST'});
    const room = await response.json(); if (!response.ok) throw new Error(room.error);
    try { localStorage.setItem('naadam-sensor-owner:' + room.code, JSON.stringify(room)); } catch {}
    history.replaceState(null, '', '#room=' + room.code);
    openRoom(room.code, room.ownerToken, 'view', room);
  } catch (e) { alert('Өрөө үүсгэж чадсангүй. ' + e.message); }
  finally { button.disabled = false; }
};
$('#sd-join').onsubmit = event => {
  event.preventDefault();
  try {
    const url = new URL($('#sd-join-link').value);
    if (url.origin !== location.origin || !url.pathname.endsWith('/sensors.html')) throw new Error();
    url.searchParams.set('join', Date.now().toString(36));
    location.assign(url.href);
  } catch { alert('Энэ сайтын камер, дууны demo холбоосыг оруулна уу.'); }
};
$('#sd-copy-command').onclick = event => copy($('#sd-vision-command').textContent, event.currentTarget);
$('#sd-copy-key').onclick = event => copy(state.owner.ownerToken, event.currentTarget);
$('#sd-view-link').onclick = event => copy(joinURL('view', state.owner.viewerToken), event.currentTarget);
$('#sd-end').onclick = async () => {
  try { await api('', {method: 'DELETE'}); state.eventsAbort?.abort(); stopCapture(); alert('Demo дууссан. Камер, микрофонууд салгагдана.'); $('#sd-end').disabled = true; }
  catch (e) { alert(e.message); }
};

async function captureError(error) {
  if ([401, 404, 410].includes(error.status)) { await stopCapture(); alert('Дамжуулалт салсан. Утасны холбоосоо дахин нээгээрэй.'); }
  else if (state.running) captureStatus('Сүлжээ саатаж байна. Дахин оролдож байна…', true);
}
async function sendFrame() {
  if (!state.running || state.frameBusy || !state.stream?.getVideoTracks().length || document.hidden) return;
  const video = $('#sd-video'); if (!video.videoWidth || video.readyState < 2) return;
  state.frameBusy = true;
  try {
    const canvas = state.captureCanvas;
    const blob = await encodeCameraFrame(video, canvas);
    if (!blob || !state.running) return;
    await api('/devices/' + state.deviceId + '/frame?seq=' + (++state.frameSequence) + '&w=' + canvas.width + '&h=' + canvas.height,
      {method: 'PUT', headers: {'Content-Type': 'image/jpeg'}, body: blob, signal: state.captureAbort.signal});
    captureStatus('Камерын дүрс дамжуулж байна ●', true);
  } catch (e) { if (e.name !== 'AbortError') captureError(e); }
  finally { state.frameBusy = false; }
}
async function sendAudio(buffer) {
  if (!state.running || state.audioBusy) return;
  state.audioBusy = true;
  try {
    const calibrating = Date.now() < state.calibrateUntil;
    await api('/devices/' + state.deviceId + '/audio?seq=' + (++state.audioSequence) + (calibrating ? '&calibrate=1' : ''),
      {method: 'PUT', headers: {'Content-Type': 'application/octet-stream'}, body: buffer, signal: state.captureAbort.signal});
    captureStatus('Дамжуулж байна ●', true);
  } catch (e) { if (e.name !== 'AbortError') captureError(e); }
  finally { state.audioBusy = false; }
}
async function startCapture() {
  if (state.running || state.starting) return;
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) { alert('Камер, микрофонд HTTPS холбоос хэрэгтэй. Утаснаас https://naadam.website/sensors.html холбоосыг ашиглаарай.'); return; }
  const camera = $('#sd-camera-on').checked, mic = $('#sd-mic-on').checked;
  if (!camera && !mic) { alert('Камер эсвэл микрофоноос нэгийг нь сонгоно уу.'); return; }
  state.starting = true; $('#sd-start').disabled = true; alert(''); captureStatus('Камер, микрофоны зөвшөөрөл хүлээж байна…');
  const generation = state.captureGeneration = (state.captureGeneration ?? 0) + 1;
  try {
    if (mic) { state.audioContext = new AudioContext(); await state.audioContext.resume(); }
    state.stream = await navigator.mediaDevices.getUserMedia({
      video: camera ? {facingMode: {ideal: $('#sd-facing').value}, width: {ideal: 960}, height: {ideal: 720}, frameRate: {ideal: 15, max: 24}} : false,
      audio: mic ? {echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1} : false,
    });
    if (generation !== state.captureGeneration || document.hidden) { await stopCapture(); return; }
    const device = await post('/devices', {name: $('#sd-device-name').value, sector: Number($('#sd-sector').value), camera, mic});
    if (generation !== state.captureGeneration || document.hidden) {
      await api('/devices/' + device.id, {method: 'DELETE'}).catch(() => {}); await stopCapture(); return;
    }
    state.deviceId = device.id; state.running = true; state.frameSequence = 0; state.audioSequence = 0;
    state.points = []; state.marking = false; state.videoShape = null; state.calibrateUntil = Date.now() + 3500;
    state.captureAbort = new AbortController();
    $('#sd-start').hidden = true; $('#sd-stop').hidden = false;
    for (const id of ['sd-camera-on', 'sd-mic-on', 'sd-facing', 'sd-device-name']) $('#' + id).disabled = true;
    $('#sd-video-box').hidden = !camera; $('#sd-calibration').hidden = !camera; $('#sd-audio-calibrate').disabled = !mic;
    if (camera) {
      $('#sd-video').srcObject = state.stream; await $('#sd-video').play();
      state.captureCanvas = document.createElement('canvas');
      state.frameTimer = setInterval(sendFrame, 1000); sendFrame();
    }
    if (mic) {
      await state.audioContext.audioWorklet.addModule(new URL('./pcm-worklet.js', import.meta.url));
      state.audioSource = state.audioContext.createMediaStreamSource(state.stream);
      state.audioNode = new AudioWorkletNode(state.audioContext, 'phone-pcm');
      state.audioNode.port.onmessage = event => sendAudio(event.data);
      state.audioMute = state.audioContext.createGain(); state.audioMute.gain.value = 0;
      state.audioSource.connect(state.audioNode); state.audioNode.connect(state.audioMute); state.audioMute.connect(state.audioContext.destination);
    }
    state.stream.getTracks().forEach(track => { track.onended = () => { if (state.running) stopCapture(); }; });
    captureStatus('Дамжуулж байна ●', true);
  } catch (e) {
    await stopCapture();
    alert(e.name === 'NotAllowedError' ? 'Камер, микрофонд зөвшөөрөл өгөөгүй байна. Хөтчийн зөвшөөрлөө шалгаад дахин асаана уу.'
      : e.name === 'NotFoundError' ? 'Камер эсвэл микрофон олдсонгүй. Ашиглах төхөөрөмжөө сонгоно уу.' : 'Дамжуулж чадсангүй. ' + e.message);
  } finally { state.starting = false; $('#sd-start').disabled = false; }
}
async function stopCapture() {
  state.captureGeneration = (state.captureGeneration ?? 0) + 1;
  const id = state.deviceId; state.deviceId = null; state.running = false; state.marking = false;
  clearInterval(state.frameTimer); state.captureAbort?.abort();
  state.stream?.getTracks().forEach(track => track.stop()); state.stream = null;
  state.audioNode?.disconnect(); state.audioSource?.disconnect(); state.audioMute?.disconnect();
  if (state.audioNode) state.audioNode.port.onmessage = null;
  await state.audioContext?.close().catch(() => {}); state.audioContext = null;
  $('#sd-video').srcObject = null; $('#sd-video-box').hidden = true; $('#sd-calibration').hidden = true; $('#sd-camera-status').hidden = true;
  $('#sd-video-box').classList.remove('marking'); $('#sd-start').hidden = false; $('#sd-stop').hidden = true;
  for (const field of ['sd-camera-on', 'sd-mic-on', 'sd-facing', 'sd-device-name']) $('#' + field).disabled = false;
  $('#sd-audio-calibrate').disabled = true; captureStatus('Зогссон');
  if (id && state.room) await api('/devices/' + id, {method: 'DELETE', keepalive: true}).catch(() => {});
}
$('#sd-start').onclick = startCapture;
$('#sd-stop').onclick = stopCapture;
$('#sd-sector').innerHTML = sectors.map((name, id) => '<option value="' + id + '">' + name + '</option>').join('');
$('#sd-sector').onchange = () => { if (state.running) post('/devices/' + state.deviceId + '/config', {sector: Number($('#sd-sector').value)}).catch(e => alert(e.message)); };
$('#sd-audio-calibrate').onclick = async () => {
  if (!state.running) return;
  try { await post('/devices/' + state.deviceId + '/config', {calibrateAudio: true}); state.calibrateUntil = Date.now() + 3500; }
  catch (e) { alert(e.message); }
};
function videoGeometry() {
  const video = $('#sd-video'), rect = video.getBoundingClientRect();
  const scale = Math.min(rect.width / (video.videoWidth || 1), rect.height / (video.videoHeight || 1));
  const width = video.videoWidth * scale, height = video.videoHeight * scale;
  return {rect, width, height, x: (rect.width - width) / 2, y: (rect.height - height) / 2};
}
function drawOverlay() {
  if (!state.running || !state.stream?.getVideoTracks().length) return;
  const geometry = videoGeometry(); if (!geometry.width) return;
  const canvas = $('#sd-overlay'), ratio = Math.min(2, devicePixelRatio || 1);
  canvas.width = Math.round(geometry.rect.width * ratio); canvas.height = Math.round(geometry.rect.height * ratio);
  const ctx = canvas.getContext('2d'); ctx.scale(ratio, ratio);
  const point = ([x, y]) => [geometry.x + x * geometry.width, geometry.y + y * geometry.height];
  const own = state.packet?.devices.find(d => d.id === state.deviceId);
  ctx.font = '12px sans-serif'; ctx.lineWidth = 2;
  for (const box of own?.detections ?? []) {
    const a = point([box.x1, box.y1]), b = point([box.x2, box.y2]);
    ctx.strokeStyle = '#f5dc9b'; ctx.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
    ctx.fillStyle = '#162f2c'; ctx.fillRect(a[0], Math.max(0, a[1] - 20), 85, 20);
    ctx.fillStyle = '#fff0c5'; ctx.fillText('Хүн ' + Math.round(box.score * 100) + '%', a[0] + 5, Math.max(14, a[1] - 6));
  }
  if (state.points.length) {
    ctx.strokeStyle = '#fe8265'; ctx.beginPath();
    state.points.forEach((p, i) => { const [x, y] = point(p); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
    if (state.points.length === 4) ctx.closePath(); ctx.stroke();
    state.points.forEach((p, i) => { const [x, y] = point(p); ctx.fillStyle = '#a04732'; ctx.beginPath(); ctx.arc(x, y, 12, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#fff2d7'; ctx.fillText(String(i + 1), x - 3, y + 4); });
  }
}
async function saveCorners(points) {
  if (!state.running) return;
  try {
    await post('/devices/' + state.deviceId + '/config', {corners: points});
    state.points = points; state.marking = false; $('#sd-video-box').classList.remove('marking');
    $('#sd-corner-instruction').textContent = '4 булан хадгалагдсан. Хүн талбайд алхахад байршил шинэчлэгдэнэ.'; drawOverlay();
  } catch (e) { alert('Булангуудыг дарааллаар нь дахин заана уу. ' + e.message); state.points = []; drawOverlay(); }
}
$('#sd-mark-corners').onclick = () => {
  state.points = []; state.marking = true; $('#sd-video-box').classList.add('marking');
  $('#sd-corner-instruction').textContent = '1-р булангаас эхлээд ижил талбайн 4 буланг заана уу. 0 / 4'; drawOverlay();
};
$('#sd-full-frame').onclick = () => saveCorners([[0, 0], [1, 0], [1, 1], [0, 1]]);
$('#sd-overlay').onpointerdown = event => {
  if (!state.marking || state.points.length >= 4) return;
  const g = videoGeometry(), x = (event.clientX - g.rect.left - g.x) / g.width, y = (event.clientY - g.rect.top - g.y) / g.height;
  if (x < 0 || x > 1 || y < 0 || y > 1) return;
  state.points.push([x, y]); $('#sd-corner-instruction').textContent = state.points.length + ' / 4 булан сонгосон'; drawOverlay();
  if (state.points.length === 4) saveCorners([...state.points]);
};
$('#sd-video').onresize = () => {
  const shape = $('#sd-video').videoWidth + 'x' + $('#sd-video').videoHeight;
  if (state.running && state.videoShape && shape !== state.videoShape) {
    state.points = []; post('/devices/' + state.deviceId + '/config', {resetCalibration: true}).catch(() => {});
    $('#sd-corner-instruction').textContent = 'Камер эргэсэн тул 4 буланг дахин заана уу.';
  }
  state.videoShape = shape; drawOverlay();
};
window.addEventListener('resize', drawOverlay);
document.addEventListener('visibilitychange', () => { if (document.hidden && (state.running || state.starting)) { stopCapture(); alert('Дэлгэц далд болсон тул камер, микрофон зогссон. Дахин асаана уу.'); } });
window.addEventListener('pagehide', () => { state.eventsAbort?.abort(); stopCapture(); clearPreviews(); });
function clearPreviews() { for (const preview of state.previews.values()) URL.revokeObjectURL(preview.url); state.previews.clear(); $('#sd-previews').replaceChildren(); }
async function renderPreviews(packet) {
  if (!state.owner || !$('#sd-camera-previews').open) return;
  const live = packet.devices.filter(d => d.camera && d.frameId);
  const ids = new Set(live.map(d => d.id));
  for (const [id, preview] of state.previews) if (!ids.has(id)) { URL.revokeObjectURL(preview.url); preview.node.remove(); state.previews.delete(id); }
  for (const d of live) {
    let preview = state.previews.get(d.id);
    if (!preview) {
      const node = document.createElement('div'); node.innerHTML = '<span class="sd-preview-name"></span><div class="sd-preview"><img alt="Утаснаас серверт ирсэн дүрс"/><svg aria-hidden="true"></svg></div>';
      $('#sd-previews').append(node); preview = {node, url: '', frameId: '', busy: false}; state.previews.set(d.id, preview);
    }
    preview.node.querySelector('.sd-preview-name').textContent = d.name;
    const svg = preview.node.querySelector('svg'); svg.setAttribute('viewBox', '0 0 1000 1000'); svg.setAttribute('preserveAspectRatio', 'none');
    svg.innerHTML = d.detections.map(box => '<rect x="' + (box.x1 * 1000) + '" y="' + (box.y1 * 1000) + '" width="' + ((box.x2 - box.x1) * 1000) + '" height="' + ((box.y2 - box.y1) * 1000) + '" fill="none" stroke="#f8d875" stroke-width="4"/>').join('');
    if (preview.frameId === d.frameId || preview.busy) continue;
    preview.busy = true;
    try {
      const response = await fetch(rootURL() + '/devices/' + d.id + '/frame?id=' + d.frameId, {headers: authorized()});
      if (response.ok) {
        const url = URL.createObjectURL(await response.blob());
        if (!$('#sd-camera-previews').open || state.previews.get(d.id) !== preview) URL.revokeObjectURL(url);
        else { URL.revokeObjectURL(preview.url); preview.url = url; preview.frameId = d.frameId; preview.node.querySelector('img').src = url; }
      }
    } catch {} finally { preview.busy = false; }
  }
}
$('#sd-camera-previews').ontoggle = () => { if ($('#sd-camera-previews').open && state.packet) renderPreviews(state.packet); else clearPreviews(); };
$('#menu-toggle').onclick = () => { const menu = $('#mobile-nav'); menu.hidden = !menu.hidden; $('#menu-toggle').setAttribute('aria-expanded', String(!menu.hidden)); };

makeField();
const params = new URLSearchParams(location.hash.slice(1)), code = params.get('room');
if (code && /^[A-HJ-NP-Z2-9]{6}$/.test(code)) {
  let owner = null; try { owner = JSON.parse(localStorage.getItem('naadam-sensor-owner:' + code)); } catch {}
  const key = params.get('key') || owner?.ownerToken, role = params.get('role') === 'send' ? 'send' : 'view';
  if (key && /^[a-f0-9]{48}$/.test(key)) {
    const sector = Number(params.get('sector') ?? 0);
    $('#sd-sector').value = sector >= 0 && sector <= 7 ? String(sector) : '0';
    $('#sd-device-name').value = (params.get('name') || 'Утас').slice(0, 40);
    openRoom(code, key, role, role === 'view' && !params.get('key') ? owner : null);
  } else alert('Өрөөний түлхүүр дутуу байна. QR эсвэл бүтэн холбогдох холбоосыг ашиглаарай.');
}
