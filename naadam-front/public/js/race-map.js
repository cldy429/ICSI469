import {RACE_PACKS, packForRank, raceGroup} from './racing.js';
import {sportIcon} from './identity.js';

const clamp = (value, min, max) => Math.max(min, Math.min(value, max));
const maxZoom = 8;
const lanes = [0, -1, 1, -2, 2];

// Keep the text clear of its neighbours. The selector always lists every pack.
function placeLabels(pins, width, height, following) {
  const used = [];
  const spacing = following ? 50 : 68;
  const offsets = [[0,-44], [0,44], [spacing,-36], [-spacing,36], [-spacing,-36], [spacing,36], [0,-80], [0,80]];
  for (const pin of pins) {
    if (used.length >= (following ? clamp(Math.floor(width / 110), 5, 9) : clamp(Math.floor(width / 125), 2, 5))) break;
    if (!following && used.some(p => Math.hypot(pin.x - p.x, pin.y - p.y) < 18)) continue;
    for (const [dx, dy] of offsets) {
      const cx = pin.x + dx, cy = pin.y + dy;
      if (cx < spacing / 2 || cx > width - spacing / 2 || cy < 26 || cy > height - 67) continue;
      if (cx < 270 && cy < 84 && height > 260) continue;
      if (used.some(p => Math.abs(cx - p.cx) < spacing && Math.abs(cy - p.cy) < 33)) continue;
      if (pins.some(p => Math.abs(cx - p.x) < spacing / 2 && Math.abs(cy - p.y) < 23)) continue;
      pin.offset = [dx,dy];
      used.push({...pin, cx, cy});
      break;
    }
  }
}

export class RaceMap {
  constructor(host, course, point, {onPick, onPack, lang}) {
    this.point = point;
    this.onPick = onPick;
    this.onPack = onPack;
    this.t = (mn, en) => lang === 'mn' ? mn : en;
    this.world = course.querySelector('.rf-world');
    this.checkpoints = [...course.querySelectorAll('.rf-checkpoint')].map(node => {
      const {e, f} = node.transform.baseVal.getItem(0).matrix;
      return {node, x: e, y: f};
    });
    // Apply one screen-space transform to the course and the HTML marker coordinates.
    course.removeAttribute('viewBox');
    this.root = document.createElement('div');
    this.root.className = 'rf-map';
    const t = this.t;
    this.root.innerHTML = `
      <div class="rf-pins"></div>
      <div class="rf-tools">
        <div class="rf-groups">
          <button type="button" class="rf-first">${sportIcon('racing')}${t('Эхний 5','Top 5')}</button>
          <button type="button" class="rf-reset" hidden>↺ ${t('Бүтэн зам','Full course')}</button>
          <select class="rf-selector" aria-label="${t('Байраар багц сонгох', 'Follow a rank group')}">
            <option value="">${t('Багц сонгох', 'Choose pack')}</option>
            ${RACE_PACKS.map(({label}, i) => '<option value="' + i + '">' + label + t('-р байр',' places') + '</option>').join('')}
          </select>
        </div>
        <div class="rf-zoom">
          <button type="button" class="rf-out" aria-label="${t('Газрын зургийг жижигрүүлэх','Zoom out')}">−</button>
          <output></output>
          <button type="button" class="rf-in" aria-label="${t('Газрын зургийг томруулах','Zoom in')}">+</button>
        </div>
      </div>`;
    this.root.prepend(course);
    host.replaceChildren(this.root);
    const get = selector => this.root.querySelector(selector);
    this.layer = get('.rf-pins');
    this.first = get('.rf-first');
    this.resetButton = get('.rf-reset');
    this.selector = get('.rf-selector');
    this.zoomIn = get('.rf-in');
    this.zoomOut = get('.rf-out');
    this.zoomLabel = get('output');
    this.first.onclick = () => this.onPack(0);
    this.resetButton.onclick = () => this.reset();
    this.selector.onchange = () => this.selector.value === '' ? this.reset() : this.onPack(Number(this.selector.value));
    this.zoomIn.onclick = () => this.zoomBy(1.5);
    this.zoomOut.onclick = () => this.zoomBy(1 / 1.5);
    this.bindPreview(host.id);
    this.layer.onclick = event => {
      const pin = event.target.closest('button');
      if (!pin) return;
      if (pin.dataset.pack != null) this.onPack(Number(pin.dataset.pack));
      else if (event.detail && this.touch && this.previewPin !== pin) this.showPreview(pin);
      else if (this.frame.selected != null) {
        const horse = this.frame.sorted.find(h => h.id === this.frame.selected);
        this.onPack(packForRank(horse.rank));
      } else this.onPick(Number(pin.dataset.racer));
    };
    this.zoom = 1;
    this.center = [500, 325];
    this.nodes = new Map();
    this.bindGestures(course);
    this.resize = new ResizeObserver(() => this.draw(0));
    this.resize.observe(this.root);
  }

  bindPreview(id) {
    const t = this.t;
    this.preview = document.createElement('aside');
    this.preview.id = id + '-horse-preview';
    this.preview.hidden = true;
    this.preview.className = 'rf-preview';
    this.preview.setAttribute('role', 'tooltip');
    this.preview.innerHTML = `
      <div class="rf-preview-head"><strong></strong><b></b></div>
      <div class="rf-preview-rider"></div>
      <dl>
        <div><dt>${t('Хурд', 'Speed')}</dt><dd></dd></div>
        <div><dt>${t('Туулсан', 'Covered')}</dt><dd></dd></div>
        <div><dt>${t('Тэргүүлэгчээс', 'Behind leader')}</dt><dd></dd></div>
      </dl>
      <div class="rf-preview-track"><i></i></div>`;
    this.root.append(this.preview);
    this.events = new AbortController();
    const {signal} = this.events;
    const pinAt = event => event.target.closest('.rf-pin[data-racer]');
    // Follow the same bib through position changes underneath a stationary pointer.
    this.root.onpointermove = event => {
      if (event.pointerType === 'touch') return;
      const pin = pinAt(event);
      if (pin !== this.previewPin) this.showPreview(pin);
    };
    this.root.onpointerleave = event => {
      if (event.pointerType !== 'touch') this.hidePreview();
    };
    this.layer.addEventListener('focusin', event => {
      if (event.target.matches(':focus-visible')) this.showPreview(pinAt(event));
    });
    this.layer.addEventListener('focusout', () => this.hidePreview());
    document.addEventListener('pointerdown', event => {
      this.touch = event.pointerType === 'touch';
      if (this.previewPin && !this.previewPin.contains(event.target)) this.hidePreview();
    }, {signal});
    window.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || !this.previewPin) return;
      event.stopPropagation();
      this.hidePreview();
    }, {capture: true, signal});
    window.addEventListener('naadam:page', () => this.hidePreview(), {signal});
  }

  showPreview(pin) {
    this.hidePreview();
    if (!pin) return;
    this.previewPin = pin;
    pin.classList.add('inspecting');
    pin.setAttribute('aria-describedby', this.preview.id);
    this.refreshPreview();
  }

  hidePreview() {
    if (!this.previewPin) return;
    this.previewPin.classList.remove('inspecting');
    this.previewPin.removeAttribute('aria-describedby');
    this.previewPin = null;
    this.preview.hidden = true;
  }

  refreshPreview() {
    const {sorted, distance, paused} = this.frame;
    const h = sorted.find(horse => horse.id === Number(this.previewPin.dataset.racer));
    if (!h || !this.previewPin.isConnected) return this.hidePreview();
    const card = this.preview, t = this.t;
    const gap = Math.round((sorted[0].progress - h.progress) * distance / 100);
    const status = h.finishedAt != null ? t('Барианд', 'Finished') :
      paused ? t('Түр зогссон', 'Paused') : this.frame.replay ? t('Давталт', 'Replay') : t('Шууд', 'Live');
    card.querySelector('strong').textContent = '#' + h.bib + ' · ' + t(h.name, h.en);
    card.querySelector('b').textContent = t(h.rank + '-р байр', 'Rank ' + h.rank);
    card.querySelector('.rf-preview-rider').textContent = status + ' · ' + t('Унаач ', 'Rider ') + h.rider + ' · ' + h.origin.split(',')[0];
    const [speed, covered, behind] = card.querySelectorAll('dd');
    speed.textContent = h.speed.toFixed(1) + t(' км/ц', ' km/h');
    covered.textContent = (h.progress * distance / 100000).toFixed(2) + t(' км', ' km');
    behind.textContent = gap.toLocaleString('en-US') + t(' м', ' m');
    card.querySelector('i').style.width = h.progress + '%';
    card.hidden = false;
  }

  update(frame) {
    const key = frame.selected != null ? 'horse-' + frame.selected : frame.pack != null ? 'pack-' + frame.pack : '';
    const changed = key !== this.key, restart = this.frame?.runId !== frame.runId || this.frame?.replay !== frame.replay;
    this.key = key;
    this.frame = frame;
    this.following = Boolean(key);
    if (changed || restart) {
      this.hidePreview();
      this.zoom = this.following ? 5 : 1;
      this.center = [500, 325];
      this.autoFit = this.following;
    }
    this.first.disabled = this.selector.disabled = !frame.sorted.length;
    this.selector.value = frame.pack ?? '';
    this.world.querySelector('.rf-progress').setAttribute('stroke-dasharray', (frame.sorted[0]?.progress ?? 0) + ' 100');
    this.draw(restart ? 0 : changed ? 460 : frame.motionMs ?? 1000);
  }

  reset() {
    if (this.following) this.onPack(null);
    else { this.zoom = 1; this.center = [500, 325]; this.draw(380); }
  }

  zoomBy(factor, anchor, duration = 220) {
    const zoom = clamp(this.zoom * factor, 1, maxZoom);
    if (zoom <= 1.01) return this.reset();
    if (this.zoom === 1 && !anchor && this.frame.sorted.length) {
      const horses = this.frame.sorted;
      this.center = this.point((horses[0].progress + horses.at(-1).progress) / 200);
    }
    if (!this.following && anchor) {
      const {width, height} = this.root.getBoundingClientRect();
      const scale = Math.min(width / 1000, height / 650);
      this.center = this.center.map((v, i) => v + (anchor[i] - [width, height][i] / 2) / scale * (1 / this.zoom - 1 / zoom));
    }
    this.zoom = zoom;
    this.autoFit = false;
    this.draw(duration);
  }

  bindGestures(course) {
    const pointers = new Map();
    const distance = () => {
      const [a, b] = [...pointers.values()];
      return Math.hypot(a[0] - b[0], a[1] - b[1]);
    };
    course.addEventListener('wheel', e => {
      // Leave ordinary page scrolling available to reach the statistics below.
      if (!e.ctrlKey && !e.metaKey && !this.root.closest('.is-expanded')) return;
      e.preventDefault();
      const rect = course.getBoundingClientRect();
      this.zoomBy(Math.exp(-e.deltaY * .003), [e.clientX - rect.left, e.clientY - rect.top], 0);
    }, {passive: false});
    course.onpointerdown = e => {
      if (e.button !== 0) return;
      course.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
    };
    course.onlostpointercapture = e => pointers.delete(e.pointerId);
    course.onpointermove = e => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const span = pointers.size === 2 ? distance() : 0;
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      if (span > 0) this.zoomBy(distance() / span, null, 0);
      else if (!this.following && this.zoom > 1) {
        this.center[0] -= (e.clientX - prev[0]) / this.scale;
        this.center[1] -= (e.clientY - prev[1]) / this.scale;
        this.draw(0);
      }
    };
  }

  draw(duration) {
    const width = this.root.clientWidth, height = this.root.clientHeight;
    if (!this.frame || !width || !height) return;
    const {sorted, pack, selected} = this.frame;
    const base = Math.min(width / 1000, height / 650);
    const pins = [];
    if (this.following) {
      const group = raceGroup(sorted, pack, selected);
      for (const [i, h] of group.entries()) {
        const fraction = h.progress / 100;
        pins.push({key:'h'+h.id, horse:h, pos:this.point(fraction), fraction, lane:lanes[i % lanes.length]});
      }
      if (!pins.length) return;
      const xs = pins.map(p => p.pos[0]), ys = pins.map(p => p.pos[1]);
      const span = a => Math.max(...a) - Math.min(...a);
      const midpoint = a => Math.min(...a) + span(a) / 2;
      this.center = [midpoint(xs), midpoint(ys)];
      if (this.autoFit) this.zoom = clamp(Math.min(5, width * .65 / (base * (span(xs) || 1)), height * .48 / (base * (span(ys) || 1))), 1.2, 5);
    } else {
      for (let i = 0; i < RACE_PACKS.length && sorted.length; i++) {
        const group = raceGroup(sorted, i);
        const fraction = group.reduce((sum, h) => sum + h.progress, 0) / (group.length * 100);
        pins.push({key:'p'+i, pack:i, pos:this.point(fraction)});
      }
      this.center[0] = clamp(this.center[0], 105, 884);
      this.center[1] = clamp(this.center[1], 174, 475);
    }
    this.scale = base * this.zoom;
    const x = width / 2 - this.center[0] * this.scale, y = height / 2 - this.center[1] * this.scale;
    this.root.style.setProperty('--move-time', duration + 'ms');
    this.world.style.transform = `translate(${x}px,${y}px) scale(${this.scale})`;
    for (const pin of pins) {
      pin.x = x + pin.pos[0] * this.scale;
      pin.y = y + pin.pos[1] * this.scale;
      // Space close runners across the road without moving them along it.
      if (pin.lane) {
        const a = this.point(pin.fraction - .002), b = this.point(pin.fraction + .002);
        const dx = b[0] - a[0], dy = b[1] - a[1];
        const shift = pin.lane * Math.min(7 * this.scale, 22) / Math.hypot(dx, dy);
        pin.x -= dy * shift;
        pin.y += dx * shift;
      }
    }
    const visible = pins.filter(p => p.x >= 0 && p.y >= 0 && p.x <= width && p.y <= height);
    placeLabels(visible, width, height, this.following);
    const signScale = clamp(this.scale, .68, 1.1);
    this.world.style.setProperty('--sign-scale', signScale / this.scale);
    for (const sign of this.checkpoints) {
      const cx = x + sign.x * this.scale, cy = y + sign.y * this.scale - 28 * signScale;
      const obscured = visible.some(p => p.offset && Math.abs(p.x + p.offset[0] - cx) < 53 && Math.abs(p.y + p.offset[1] - cy) < 27);
      sign.node.style.opacity = obscured ? 0 : 1;
    }
    const keys = new Set(visible.map(p => p.key));
    for (const [key, node] of this.nodes) if (!keys.has(key)) { node.remove(); this.nodes.delete(key); }
    for (const pin of visible) this.drawPin(pin);
    if (this.previewPin) this.refreshPreview();
    const overview = this.zoom === 1 && !this.following;
    this.first.hidden = !overview;
    this.resetButton.hidden = overview;
    this.root.classList.toggle('zoomed', !overview);
    this.root.classList.toggle('following', this.following);
    this.zoomLabel.textContent = Number(this.zoom.toFixed(1)) + '×';
    this.zoomOut.disabled = overview;
    this.zoomIn.disabled = this.zoom >= maxZoom;
  }

  drawPin({key, horse, pack, x, y, offset}) {
    let node = this.nodes.get(key);
    if (!node) {
      node = document.createElement('button');
      node.type = 'button';
      node.className = 'rf-pin';
      node.innerHTML = '<i></i><span></span>';
      if (horse) node.dataset.racer = horse.id;
      else node.dataset.pack = pack;
      this.nodes.set(key, node);
      this.layer.append(node);
    }
    node.classList.toggle('lead', pack === 0 || horse?.rank === 1);
    node.classList.toggle('labelled', Boolean(offset));
    const [dx, dy] = offset ?? [0,-38];
    node.style.transform = `translate(${x}px,${y}px)`;
    node.style.setProperty('--dx', dx + 'px');
    node.style.setProperty('--dy', dy + 'px');
    node.style.setProperty('--angle', Math.atan2(dy, dx) + 'rad');
    node.style.setProperty('--length', Math.hypot(dx, dy) + 'px');
    const name = horse ? '#' + horse.bib : RACE_PACKS[pack].label;
    node.querySelector('span').textContent = this.frame.selected != null ? name + ' · ' + this.t(horse.name, horse.en) : name;
    node.setAttribute('aria-label', horse ? name + ' · ' + this.t(horse.name, horse.en) + ' · ' + horse.rank + this.t('-р байр', ' place')
      : this.t('Дагах · ', 'Follow · ') + name + this.t('-р байр', ' places'));
  }

  destroy() {
    this.hidePreview();
    this.events.abort();
    this.resize.disconnect();
    this.root.remove();
  }
}
