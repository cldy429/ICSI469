// NAADAM field views — flat SVG drawings of the wrestling field, the race route and the archery target.
// Each view builds its SVG once and then only moves the dots, so CSS transitions animate every change.
import {spectatorClothes, spectatorFace, spectatorLook} from './spectators.js';
import {WrestlingBoutPreview} from './bout-preview.js';
const NS = 'http://www.w3.org/2000/svg';
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const svg = (viewBox, inner, cls) => {
  const t = document.createElementNS(NS, 'svg');
  t.setAttribute('viewBox', viewBox);
  t.setAttribute('class', 'field-svg ' + cls);
  t.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  t.innerHTML = inner;
  return t;
};
const move = (node, x, y) => { node.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`; };
let uid = 0;
// Text drawn inside the SVGs; live.js sets these for the current language before building the views.
const LABELS = {tribune: 'ШҮҮГЧИЙН ТАВЦАН', start: 'ГАРАА', finish: 'БАРИА', km: 'км', uukhai: 'Уухай!', wind: 'САЛХИ', m: 'м', ms: 'м/с', men: 'ЭРЭГТЭЙ', women: 'ЭМЭГТЭЙ', round: 'ҮЕ', finished: 'ДУУСЛАА', lang: 'mn'};
export const setFieldLabels = labels => Object.assign(LABELS, labels);

/* ---------------- Wrestling field ---------------- */
// Bout pairs follow app.js: 0–3 first round, 4–5 semi-finals, 6 final.
export function boutPair(i, winners) {
  if (i < 4) return [i * 2, i * 2 + 1];
  if (i < 6) { const k = (i - 4) * 2; return [winners[k], winners[k + 1]]; }
  return [winners[4], winners[5]];
}
export function fighterStates(bracket) {
  const step = bracket?.step || 0, winners = bracket?.winners || [];
  const out = new Set(), wins = Array(8).fill(0);
  for (let k = 0; k < step; k++) {
    const [a, b] = boutPair(k, winners), w = winners[k];
    out.add(w === a ? b : a); wins[w]++;
  }
  return {step, next: bracket?.next || null, champion: step >= 7 ? winners[6] : null, out, wins};
}

const SLOTS = [[215, 175], [585, 175], [215, 300], [585, 300]];
const CENTER = [400, 238];
function flags(n, x0, x1, y) {
  const colors = ['#c4272f', '#0066b3', '#f4dba4'];
  return Array.from({length: n}, (_, i) => {
    const x = x0 + (x1 - x0) * i / (n - 1);
    return `<line x1="${x}" y1="${y}" x2="${x}" y2="${y - 26}" stroke="#d9cfb8" stroke-width="1.4"/><path class="fld-flag" style="animation-delay:${(i % 5) * -.4}s" d="M${x} ${y - 26}l14 4-14 5z" fill="${colors[i % 3]}"/>`;
  }).join('');
}
function ger(x, y, s = 1) {
  return `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-22 0v-14h44V0z" fill="#f3efe6"/><path d="M-25 -14 0 -27 25 -14z" fill="#e7e0d0"/><path d="M-22 -10h44" stroke="#c4272f" stroke-width="2"/><rect x="-5" y="-11" width="10" height="11" fill="#c4272f"/><circle cy="-27" r="2.5" fill="#c99441"/></g>`;
}

export class WrestlingField {
  constructor(host, {colors, initials, name, onPick, compact = false}) {
    this.host = host; this.colors = colors; this.initials = initials; this.name = name; this.onPick = onPick;
    const id = 'wf' + (++uid);
    // Nine white banners (Есөн хөлт цагаан туг) stand in front of the judges' tribune.
    const banners = Array.from({length: 9}, (_, i) => {
      const x = 340 + i * 15;
      return `<line x1="${x}" y1="80" x2="${x}" y2="48" stroke="#e9e2cf" stroke-width="1.6"/><ellipse cx="${x}" cy="54" rx="4" ry="7" fill="#fffdf6"/><path d="M${x - 3} 46h6l-3-6z" fill="#c99441"/>`;
    }).join('');
    const crowd = Array.from({length: 150}, (_, i) => {
      const a = i / 150 * Math.PI * 2, rr = 1 + (i % 3) * .035;
      const x = 400 + Math.cos(a) * 372 * rr, y = 238 + Math.sin(a) * 196 * rr;
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.2" fill="${['#e0524a', '#3d8bd4', '#f4dba4', '#5cc98a', '#fff'][i % 5]}" opacity=".55"/>`;
    }).join('');
    const dots = Array.from({length: 8}, (_, i) => {
      const [c1, c2] = colors[i % colors.length];
      return `<g class="wr-dot" data-fighter="${i}" tabindex="0" role="button" aria-label="${esc(name(i))}">
        <g class="wr-body">
          <circle class="wr-halo" r="27"/>
          <circle class="wr-ring" r="21"/>
          <circle r="17" fill="url(#${id}-g${i})"/>
          <text class="wr-ini" y="5">${esc(initials(i))}</text>
          <path class="wr-crown" d="M-11 -24l4 -10 7 6 7-6 4 10z"/>
          <text class="wr-name" y="40">${esc(name(i))}</text>
        </g>
        <defs><linearGradient id="${id}-g${i}" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
      </g>`;
    }).join('');
    this.svg = svg('0 0 800 470', `
      <defs>
        <radialGradient id="${id}-grass" cx="50%" cy="45%" r="60%"><stop stop-color="#4f9a55"/><stop offset="1" stop-color="#2f6d3c"/></radialGradient>
        <pattern id="${id}-mow" width="60" height="470" patternUnits="userSpaceOnUse"><rect width="30" height="470" fill="#fff" opacity=".05"/></pattern>
      </defs>
      <rect width="800" height="470" fill="#13283a"/>
      <ellipse cx="400" cy="238" rx="392" ry="214" fill="#1d3a50"/>
      ${crowd}
      <ellipse cx="400" cy="238" rx="340" ry="172" fill="url(#${id}-grass)"/>
      <ellipse cx="400" cy="238" rx="340" ry="172" fill="url(#${id}-mow)"/>
      <ellipse cx="400" cy="238" rx="318" ry="156" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="2" stroke-dasharray="7 7"/>
      <ellipse cx="400" cy="238" rx="78" ry="40" fill="none" stroke="#f4dba4" stroke-opacity=".5" stroke-width="2"/>
      <rect x="318" y="76" width="164" height="22" rx="4" fill="#0c2236" stroke="#c99441" stroke-opacity=".7"/>
      <text x="400" y="91" class="fld-label">${LABELS.tribune}</text>
      ${banners}
      ${flags(13, 120, 680, 418)}
      ${ger(96, 128, .9)}${ger(704, 128, .9)}${ger(70, 352, .8)}${ger(730, 352, .8)}
      <g class="wr-ref"><circle r="7" fill="#f4dba4"/><path d="M-7 -4h14l-7-9z" fill="#c4272f"/></g>
      <g class="wr-ref"><circle r="7" fill="#f4dba4"/><path d="M-7 -4h14l-7-9z" fill="#c4272f"/></g>
      <g class="wr-dots">${dots}</g>`, compact ? 'wrestling compact' : 'wrestling');
    this.dots = [...this.svg.querySelectorAll('.wr-dot')];
    this.refs = [...this.svg.querySelectorAll('.wr-ref')];
    this.svg.addEventListener('click', e => { const d = e.target.closest('.wr-dot'); if (d) this.onPick(+d.dataset.fighter); });
    this.svg.addEventListener('keydown', e => { const d = e.target.closest('.wr-dot'); if (d && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); this.onPick(+d.dataset.fighter); } });
    host.replaceChildren(this.svg);
  }
  update(bracket, {focus = null} = {}) {
    const st = fighterStates(bracket), [a, b] = st.next || [-1, -1];
    const outOrder = [...st.out];
    this.dots.forEach((d, i) => {
      let x, y;
      const pairSlot = SLOTS[Math.floor(i / 2)];
      if (i === st.champion) [x, y] = CENTER;
      else if (i === a || i === b) [x, y] = [CENTER[0] + (i === a ? -50 : 50), CENTER[1]];
      // Eliminated wrestlers step off to the edge of the field on their half of the bracket.
      else if (st.out.has(i)) { const side = i < 4 ? 0 : 1, k = outOrder.filter(o => (o < 4 ? 0 : 1) === side).indexOf(i); [x, y] = [side ? 690 : 110, 178 + k * 44]; }
      else [x, y] = [pairSlot[0] + (i % 2 ? 46 : -46), pairSlot[1]];
      move(d, x, y);
      d.classList.toggle('current', i === a || i === b);
      d.classList.toggle('out', st.out.has(i));
      d.classList.toggle('adv', st.wins[i] > 0 && !st.out.has(i) && i !== st.champion);
      d.classList.toggle('champ', i === st.champion);
      d.classList.toggle('focus', i === focus);
      d.classList.toggle('left', i === a);
    });
    const busy = !!st.next;
    this.refs.forEach((r, k) => { move(r, CENTER[0] + (k ? 92 : -92), CENTER[1] - 30); r.style.opacity = busy ? 1 : 0; });
    this.state = st;
  }
  // Short grappling animation for the current pair; resolves when it ends.
  grapple(ms = 2200) {
    this.svg.classList.add('grappling');
    return new Promise(res => setTimeout(() => { this.svg.classList.remove('grappling'); res(); }, ms));
  }
}

/* ---------------- Live wrestling positions ---------------- */
const STADIUM = {x: 480, y: 260};
const TRAIL_SECONDS = 4;
const FIGURE_SCALE = .8;
const POSITION_TRANSITION_MS = 1000;

const FAN_GESTURES = [
  {name: 'clap', arm: 'M-6 4Q-11 8-6 8L-2.4 3.5', hand: [-2.4, 3.5], mouth: 1},
  {name: 'shout', arm: 'M-6 5Q-13 1-9-6', hand: [-8.6, -7], mouth: 2.3},
  {name: 'wave', arm: 'M-6 5Q-11 0-14-11', hand: [-14, -12], mouth: 1.5},
];
const FAN_SKIN = ['#efc299', '#ba855f', '#ffd3a9', '#a87155'];

function stadiumSpectator(index, x, y, shirt) {
  const {name, arm, hand: [hx, hy], mouth} = FAN_GESTURES[index % FAN_GESTURES.length];
  const arms = [1, -1].map(side => `<g transform="scale(${side} 1)">
    <g class="wt-fan-arm"><path d="${arm}"/><circle cx="${hx}" cy="${hy}" r="2.4"/></g>
  </g>`).join('');
  return `<g class="wt-spectator wt-fan-${name}${spectatorLook(index).deel ? ' wt-fan-deel' : ''}" data-crowd-min="${2 + index % 4}"
      transform="translate(${x.toFixed(1)} ${y.toFixed(1)})" style="--fan-shirt:${shirt};--fan-skin:${FAN_SKIN[index % FAN_SKIN.length]};--fan-delay:${(index % 7) * -.11}s">
    <g class="wt-fan-upright">
      <g class="wt-fan-figure"><g class="wt-fan-person">
        ${spectatorClothes(index)}
        ${arms}
        ${spectatorFace(index, mouth)}
      </g></g>
    </g>
  </g>`;
}

function stadiumField(id) {
  const seatColors = ['#b27c52', '#a44b42', '#d3bb91', '#557e90', '#719087', '#7b627f', '#c6c9b7'];
  const seatsPerRow = 144;
  const fanSeats = new Map(Array.from({length: 24}, (_, i) => [Math.floor((i + .5) * seatsPerRow / 24), i]));
  const spectators = [];
  const symbols = Array.from({length: 12}, (_, i) => `<g id="${id}-fan-${i}">
    ${spectatorClothes(i)}<path d="M-7 3-8 8-4 9M7 3 8 8 4 9" fill="none" stroke="var(--fan-shirt)" stroke-width="3.5" stroke-linecap="round"/>
    ${spectatorFace(i, .6)}</g>`).join('');
  const seats = Array.from({length: 4}, (_, row) => {
    const rx = 419 + row * 8, ry = 218 + row * 8;
    const dots = Array.from({length: seatsPerRow}, (_, i) => {
      if (i % 18 < 2) return '';
      const angle = (i + row % 2 / 2) / seatsPerRow * Math.PI * 2;
      const x = STADIUM.x + rx * Math.cos(angle), y = STADIUM.y + ry * Math.sin(angle);
      const color = seatColors[(i + row * 3) % seatColors.length];
      const fan = row === 1 ? fanSeats.get(i) : undefined;
      if (fan !== undefined) {
        spectators.push(stadiumSpectator(fan, x, y, color));
        return '';
      }
      return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})" style="--fan-shirt:${color};--fan-skin:${FAN_SKIN[(i + row) % FAN_SKIN.length]}"><g class="wt-fan-upright"><use href="#${id}-fan-${(i + row * 5) % 12}" transform="scale(.24)"/></g></g>`;
    }).join('');
    return `<ellipse cx="480" cy="260" rx="${rx}" ry="${ry}" fill="none" stroke="#a4b6ac" stroke-opacity=".19" stroke-width="1.5"/>${dots}`;
  }).join('');
  const aisles = Array.from({length: 8}, (_, i) => {
    const angle = (i * 18 + .5) / seatsPerRow * Math.PI * 2;
    const point = (rx, ry) => [480 + Math.cos(angle) * rx, 260 + Math.sin(angle) * ry];
    const [x, y] = point(414, 214), [ex, ey] = point(450, 242);
    const steps = Array.from({length: 6}, (_, j) => {
      const [sx, sy] = point(417 + j * 6, 216 + j * 5);
      return `<path d="M${sx - Math.sin(angle) * 3} ${sy + Math.cos(angle) * 3}l${Math.sin(angle) * 6} ${-Math.cos(angle) * 6}"/>`;
    }).join('');
    return `<path d="M${x} ${y}L${ex} ${ey}" stroke="#a6ab91" stroke-width="8" stroke-opacity=".3"/><g stroke="#d6ccb0" stroke-opacity=".42" stroke-width=".9">${steps}</g>`;
  }).join('');
  const rail = Array.from({length: 60}, (_, i) => {
    const a = i / 60 * Math.PI * 2;
    return `<path d="M${480 + Math.cos(a) * 411} ${260 + Math.sin(a) * 212}l0 -4"/>`;
  }).join('');

  return `<g class="wt-bowl" aria-hidden="true">
      <defs>${symbols}</defs>
      <ellipse cx="480" cy="269" rx="461" ry="247" fill="#071a1c" opacity=".6"/>
      <ellipse cx="480" cy="263" rx="457" ry="247" fill="#8d927c" stroke="#c4c2a0" stroke-width="1.5"/>
      <ellipse cx="480" cy="260" rx="453" ry="244" fill="#18323e" stroke="#526b70" stroke-width="2"/>
      <ellipse cx="480" cy="260" rx="447" ry="239" fill="none" stroke="#81918a" stroke-width=".8"/>
      ${aisles}
      ${seats}
      <ellipse cx="480" cy="260" rx="412" ry="213" fill="#b08b61" stroke="#dbcfaa" stroke-width="1.2"/>
      <ellipse cx="480" cy="260" rx="408" ry="209" fill="none" stroke="#6f5140" stroke-width="1.5"/>
      <ellipse cx="480" cy="260" rx="404" ry="205" fill="none" stroke="#dec29a" stroke-width=".9"/>
      <ellipse cx="480" cy="260" rx="400" ry="201" fill="#4d8354" stroke="#d3d8a6" stroke-width="1.5"/>
      <g stroke="#e4d6b0" stroke-width=".8" stroke-opacity=".6">${rail}</g>
      <g fill="none" stroke="#e4edc7" stroke-opacity=".55">
        <ellipse cx="480" cy="260" rx="376" ry="177" stroke-dasharray="4 7"/>
        <circle cx="480" cy="260" r="77"/>
        <path d="M480 176v16m0 136v16m-84-84h16m136 0h16"/>
      </g>
      <path d="M480 233 507 260 480 287 453 260Z M480 247 493 260 480 273 467 260Z" fill="none" stroke="#f7e3ae" stroke-opacity=".44"/>
      ${ger(145, 177, .58)}${ger(815, 177, .58)}${ger(145, 358, .58)}${ger(815, 358, .58)}
      <g class="wt-tribune">
        <path d="M402 72q78-28 156 0l-7 19q-71-20-142 0Z" fill="#203e4d" stroke="#d3b479" stroke-width="1.3"/>
        <path d="M408 76q72-23 144 0" fill="none" stroke="#a64e3f" stroke-width="5"/>
        <path d="M418 77l5-5 5 5-5 5Zm22-4 5-5 5 5-5 5Zm35-2 5-5 5 5-5 5Zm35 2 5-5 5 5-5 5Zm22 4 5-5 5 5-5 5Z" fill="none" stroke="#ddbd7e" stroke-width=".85"/>
        ${Array.from({length: 9}, (_, i) => {
          const x = 440 + i * 10, y = 89 + Math.abs(i - 4) * .7;
          return `<path d="M${x} ${y}v-19" stroke="#ebdfbc" stroke-width="1"/><path d="M${x - 2.5} ${y - 15}q2.5-6 5 0l1 9q-3.5 4-7 0Z" fill="#fff8df"/><path d="M${x - 2} ${y - 20}h4l-2-4Z" fill="#d9ad63"/>`;
        }).join('')}
      </g>
      <g class="wt-crowd-effects" aria-hidden="true">${spectators.join('')}</g>
    </g>`;
}

export class WrestlingTrackingField {
  constructor(host, boutCount, onPick) {
    const id = 'wt' + (++uid);
    const bouts = Array.from({length: boutCount}, (_, index) => {
      const markers = [0, 1].map(side => `
        <g class="wt-marker" data-side="${side}" role="button" tabindex="0" aria-expanded="false" aria-controls="wt-pair-panel">
          <title></title>
          <circle class="wt-hit" r="25"/>
          <g class="wt-figure" aria-hidden="true">
            <circle class="wt-token" r="18"/>
            <g class="wt-athlete" transform="scale(.78)">
              <path class="wt-boots" d="M-7 -5h-8m8 10h-8"/>
              <path class="wt-vest" d="M-9 -7Q-3 -10 3 -7V7Q-3 10 -9 7Z"/>
              <path class="wt-arms wt-ready" d="M0 -7q3-8 10-6M0 7q3 8 10 6"/>
              <path class="wt-arms wt-grip" d="M0 -7q7-6 16-3M0 7q7 6 16 3"/>
              <circle class="wt-head" cx="6" r="5"/>
            </g>
            <text class="wt-rank-symbol" x="14" y="-12"></text>
          </g>
          <text class="wt-name" lengthAdjust="spacingAndGlyphs" aria-hidden="true"></text>
        </g>`).join('');
      return `<g class="wt-bout" data-bout="${index}">
        <path class="wt-pair-hit" aria-hidden="true"/>
        <g class="wt-trails" aria-hidden="true"><polyline/><polyline/></g>
        <path class="wt-link" aria-hidden="true"/>
        <g class="wt-bolt" aria-hidden="true"><path class="wt-bolt-halo"/><path class="wt-bolt-core"/><path class="wt-bolt-fork"/></g>
        ${markers}
      </g>`;
    }).join('');
    this.svg = svg('0 0 960 520', `${stadiumField(id)}
      <g class="wt-bouts" style="display:none">${bouts}</g>
      <g class="wt-chant" aria-hidden="true" hidden>
        <path/>
        <text y="19" lengthAdjust="spacingAndGlyphs"></text>
      </g>`, 'wrestling-tracking');
    this.svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    this.svg.style.setProperty('--wt-move-duration', POSITION_TRANSITION_MS + 'ms');
    this.bowl = this.svg.querySelector('.wt-bowl');
    this.crowdCues = [...this.bowl.querySelectorAll('[data-crowd-min]')];
    this.uprightFans = this.bowl.querySelectorAll('.wt-fan-upright');
    this.shoutingFans = [...this.bowl.querySelectorAll('.wt-fan-shout')].map(fan => {
      const {e: x, f: y} = fan.transform.baseVal.getItem(0).matrix;
      return {x, y};
    });
    this.chant = this.svg.querySelector('.wt-chant');
    this.chantOutline = this.chant.querySelector('path');
    this.chantText = this.chant.querySelector('text');
    this.boutLayer = this.svg.querySelector('.wt-bouts');
    this.bouts = [...this.boutLayer.children].map(root => ({
      root,
      dots: root.querySelectorAll('.wt-marker'),
      labels: root.querySelectorAll('.wt-name'),
      athletes: root.querySelectorAll('.wt-athlete'),
      trails: root.querySelectorAll('.wt-trails polyline'),
      link: root.querySelector('.wt-link'),
      hit: root.querySelector('.wt-pair-hit'),
      bolt: root.querySelectorAll('.wt-bolt path'),
    }));
    this.history = [];
    this.preview = new WrestlingBoutPreview(this, (slot, side) => onPick(slot, this.bouts[slot].dots[side]), id + '-preview');
    const pick = event => {
      const bout = event.target.closest('.wt-bout');
      if (!bout) return;
      const slot = Number(bout.dataset.bout);
      const marker = event.target.closest('.wt-marker') ?? this.bouts[slot].dots[0];
      event.preventDefault();
      this.preview.open(slot, {pin: true, trigger: marker});
    };
    this.svg.addEventListener('click', pick);
    // Touch focus otherwise opens the hover card before the synthetic click,
    // putting the card under the finger and stealing that first tap.
    this.svg.addEventListener('pointerdown', event => {
      if (event.pointerType === 'touch' && event.target.closest('.wt-bout')) event.preventDefault();
    });
    this.svg.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') pick(event);
      if (event.key === 'Tab' && !event.shiftKey && this.preview.pinned && !this.preview.element.hidden) {
        event.preventDefault(); this.preview.element.querySelector('.wt-duel-pin').focus({preventScroll: true});
      }
    });
    this.bouts.forEach((view, slot) => {
      view.root.addEventListener('pointerenter', event => {
        if (event.pointerType !== 'touch' && matchMedia('(hover: hover)').matches) this.preview.hover(slot, event.target.closest('.wt-marker') ?? view.dots[0]);
      });
      view.root.addEventListener('pointerleave', () => this.preview.scheduleClose());
      view.root.addEventListener('focusin', event => {
        if (!this.preview.pinned) this.preview.open(slot, {trigger: event.target.closest('.wt-marker') ?? view.dots[0]});
      });
      view.root.addEventListener('focusout', event => {
        if (!view.root.contains(event.relatedTarget) && !this.preview.element?.contains(event.relatedTarget)) this.preview.scheduleClose();
      });
    });
    host.replaceChildren(this.svg);
    const resize = ({width, height}) => {
      if (!width || !height) return;
      const portrait = width < height;
      if (this.portrait !== portrait) {
        this.portrait = portrait;
        this.svg.classList.toggle('wt-portrait', portrait);
        this.svg.setAttribute('viewBox', portrait ? '220 -220 520 960' : '0 0 960 520');
        this.bowl.setAttribute('transform', portrait ? 'rotate(90 480 260)' : '');
        this.uprightFans.forEach(fan => fan.setAttribute('transform', portrait ? 'rotate(-90)' : ''));
        this.layoutChant();
        if (this.positions) {
          this.fitNames();
          cancelAnimationFrame(this.animation);
          this.snapMarkers(this.bouts);
          this.draw(this.target ?? this.positions);
          this.finishSnap(this.bouts);
        }
      }
    };
    if ('ResizeObserver' in window) {
      this.resizeObserver = new ResizeObserver(([entry]) => resize(entry.contentRect));
      this.resizeObserver.observe(host);
    } else {
      this.onResize = () => resize(host.getBoundingClientRect());
      window.addEventListener('resize', this.onResize);
    }
  }

  setCrowdLevel(level) {
    this.crowdCues.forEach(cue => cue.classList.toggle('wt-cheering', level >= Number(cue.dataset.crowdMin)));
  }

  layoutChant() {
    if (!this.chantFan) return;
    const {x, y} = this.chantFan;
    const [px, py] = this.portrait ? [STADIUM.x - (y - STADIUM.y), STADIUM.y + (x - STADIUM.x)] : [x, y];
    const view = this.svg.viewBox.baseVal;
    const center = Math.max(view.x + 111, Math.min(view.x + view.width - 111, px));
    const below = py < STADIUM.y;
    const top = below ? py + 23 : py - 59;
    const tailX = px - center;
    const base = Math.max(-87, Math.min(87, tailX));
    const topTail = below ? `H${base - 7}L${tailX} -10 ${base + 7} 0` : '';
    const bottomTail = below ? '' : `H${base + 7}L${tailX} 47 ${base - 7} 28`;
    this.chantOutline.setAttribute('d', `M-96 0${topTail}H96a10 10 0 0 1 10 10v8a10 10 0 0 1-10 10${bottomTail}H-96a10 10 0 0 1-10-10v-8a10 10 0 0 1 10-10Z`);
    this.chant.setAttribute('transform', `translate(${center} ${top})`);
  }

  setCrowdChant(message) {
    clearTimeout(this.chantTimer);
    this.chantFan = null;
    this.chant.toggleAttribute('hidden', !message);
    this.chantText.textContent = message;
    this.chantText.removeAttribute('textLength');
    if (!message) return;
    if (this.chantText.getComputedTextLength() > 190) this.chantText.setAttribute('textLength', '190');

    // Avoid seats whose bubbles would sit behind the bout panel on narrow screens.
    const available = this.shoutingFans.filter(({x, y}) => x < 800 && (y < 400 || x < STADIUM.x));
    const count = Math.random() < .5 ? 2 : 3;
    const fans = Array.from({length: count}, () => available.splice(Math.floor(Math.random() * available.length), 1)[0]);
    const next = () => {
      this.chantFan = fans.shift();
      this.layoutChant();
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        this.chant.animate?.([{opacity: .35}, {opacity: 1}], 160);
      }
      if (fans.length) this.chantTimer = setTimeout(next, 1800 / count);
    };
    next();
  }

  setWrestlers(bouts) {
    this.bouts.forEach((view, i) => {
      const pair = bouts[i];
      view.root.style.display = pair ? '' : 'none';
      const identity = pair?.map(wrestler => wrestler.id).join(',') ?? '';
      if (view.identity !== identity) view.rosterChanged = true;
      view.identity = identity;
      view.profiles = pair;
      if (!pair) return;
      const {dots, labels, trails} = view;
      dots.forEach((dot, side) => {
        const {id, name, shortName, title, rank} = pair[side];
        dot.dataset.wrestlerId = id;
        const label = `${name} · ${title}`;
        dot.setAttribute('aria-label', label);
        dot.querySelector('title').textContent = label;
        dot.style.setProperty('--wt-rank', rank.color);
        const figure = dot.querySelector('.wt-figure');
        figure.removeAttribute('transform');
        figure.style.transform = `scale(${FIGURE_SCALE * rank.scale * (i === this.previewSlot ? 1.2 : 1)})`;
        dot.querySelector('.wt-rank-symbol').textContent = rank.symbol;
        trails[side].style.setProperty('--wt-rank', rank.color);
        labels[side].textContent = shortName;
      });
    });
    this.fitNames();
  }

  highlightBout(slot) {
    this.previewSlot = slot;
    this.bouts.forEach((view, index) => {
      view.root.classList.toggle('wt-previewed', index === slot);
      view.dots.forEach((dot, side) => {
        const rank = view.profiles?.[side]?.rank;
        if (rank) dot.querySelector('.wt-figure').style.transform = `scale(${FIGURE_SCALE * rank.scale * (index === slot ? 1.2 : 1)})`;
      });
    });
  }

  fitNames() {
    for (const {labels} of this.bouts) {
      for (const label of labels) {
        label.removeAttribute('textLength');
        if (label.getComputedTextLength() > 120) label.setAttribute('textLength', '120');
      }
    }
  }

  layoutNames(bout, x) {
    const direction = this.portrait ? Math.sign(x - STADIUM.x) : 0;
    if (bout.labelDirection === direction) return;
    bout.labelDirection = direction;
    bout.labels.forEach((label, side) => {
      label.setAttribute('x', direction * 20);
      label.setAttribute('y', direction ? 3 : side === 0 ? -20 : 24);
      label.setAttribute('text-anchor', direction === -1 ? 'end' : direction === 1 ? 'start' : 'middle');
    });
  }

  select(index) {
    this.bouts.forEach(({root, dots}, i) => {
      root.classList.toggle('wt-selected', i === index);
      dots.forEach(dot => dot.setAttribute('aria-expanded', String(i === index || i === this.previewSlot)));
    });
  }

  project({x, y}) {
    const dx = (x - 50) * 5.4, dy = (y - 50) * 2.7;
    return this.portrait ? [STADIUM.x - dy, STADIUM.y + dx] : [STADIUM.x + dx, STADIUM.y + dy];
  }

  snapMarkers(views) {
    views.forEach(view => view.root.classList.add('wt-snap'));
  }

  finishSnap(views) {
    if (!views.length) return;
    // Commit the new entrants' initial positions before enabling their next transition.
    this.svg.getBoundingClientRect();
    views.forEach(view => view.root.classList.remove('wt-snap'));
  }

  draw(positions, moveMarkers = true) {
    this.positions = positions;
    const points = positions.map(point => point ? this.project(point) : null);
    const history = this.history.map(frame => frame.map(point => point ? this.project(point) : null));
    this.bouts.forEach((bout, index) => {
      const offset = index * 2;
      const pair = points.slice(offset, offset + 2);
      if (!pair[0] || !pair[1]) return;
      const [[x, y], [endX, endY]] = pair;
      this.layoutNames(bout, (x + endX) / 2);
      bout.link.setAttribute('d', `M${x} ${y}L${endX} ${endY}`);
      bout.hit.setAttribute('d', `M${x} ${y}L${endX} ${endY}`);
      const heading = Math.atan2(endY - y, endX - x) * 180 / Math.PI;
      pair.forEach(([px, py], side) => {
        if (moveMarkers) move(bout.dots[side], px, py);
        const fallen = bout.dots[side].classList.contains('wt-fallen');
        bout.athletes[side].setAttribute('transform', `rotate(${heading + 180 * side + (fallen ? 90 : 0)}) scale(.78)`);
        const path = history.filter(frame => frame[offset + side]).map(frame => frame[offset + side].join(','));
        bout.trails[side].setAttribute('points', [...path, `${px},${py}`].join(' '));
      });
      if (bout.contact) this.drawBolt(bout.bolt, pair);
    });
  }

  drawBolt(paths, points) {
    const [[x, y], [endX, endY]] = points;
    const dx = endX - x, dy = endY - y;
    const length = Math.hypot(dx, dy) || 1;
    const at = (along, offset) => `${x + along * dx - offset * dy / length} ${y + along * dy + offset * dx / length}`;
    const corners = [[.30, 0], [.38, -9], [.47, 10], [.54, -8], [.63, 7], [.72, 0]];
    const zigzag = corners.map(([along, offset]) => at(along, offset));
    const path = `M${x} ${y}L${zigzag.join('L')}L${endX} ${endY}`;
    paths[0].setAttribute('d', path);
    paths[1].setAttribute('d', path);
    paths[2].setAttribute('d', `M${at(.38, -9)}L${at(.50, -17)}L${at(.62, -14)}M${at(.47, 10)}L${at(.54, 17)}L${at(.66, 13)}`);
  }

  update(bouts, animate = false) {
    cancelAnimationFrame(this.animation);
    this.currentBouts = bouts;
    this.preview.update();
    const positions = bouts.flatMap(bout => bout?.wrestlers ?? [null, null]);
    const changed = this.bouts.filter(view => view.rosterChanged);
    this.bouts.forEach((view, i) => {
      view.root.style.display = bouts[i] ? '' : 'none';
      view.root.dataset.phase = bouts[i]?.phase ?? '';
      view.contact = bouts[i]?.phase === 'grapple';
      view.root.classList.toggle('wt-contact', view.contact);
      view.root.classList.toggle('wt-arriving', Boolean(bouts[i] && view.rosterChanged));
      view.dots.forEach((dot, side) => {
        dot.classList.toggle('wt-winner', bouts[i]?.wrestlers[side].state === 'winner');
        dot.classList.toggle('wt-fallen', bouts[i]?.wrestlers[side].state === 'fallen');
      });
    });
    if (this.boutLayer.style.display === 'none' && bouts.some(Boolean)) {
      this.boutLayer.style.display = '';
      this.fitNames();
    }
    if (animate && this.target) this.history = [...this.history, this.target].slice(-TRAIL_SECONDS);
    else this.history = [];
    const from = this.positions?.slice() ?? positions.slice();
    // Replacing one pair must never cancel the other 15 pairs' movement. Remove
    // just that slot's previous identities from both the transition and its trail.
    this.bouts.forEach((view, index) => {
      if (!view.rosterChanged) return;
      for (const offset of [index * 2, index * 2 + 1]) {
        from[offset] = positions[offset];
        this.history.forEach(frame => { frame[offset] = null; });
      }
      view.rosterChanged = false;
    });
    this.target = positions;
    if (!animate || !this.positions || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.snapMarkers(this.bouts);
      this.draw(positions);
      this.finishSnap(this.bouts);
      return;
    }

    this.snapMarkers(changed);
    // CSS transitions move markers once per incoming frame. The connection and
    // lightning follow the same interpolation, instead of jumping to the new ends.
    positions.forEach((point, i) => {
      if (point) move(this.bouts[Math.floor(i / 2)].dots[i % 2], ...this.project(point));
    });
    this.finishSnap(changed);
    const started = performance.now();
    this.draw(from, false);
    const step = now => {
      const fraction = Math.min(1, (now - started) / POSITION_TRANSITION_MS);
      this.draw(from.map((point, i) => !positions[i] ? null : !point ? positions[i] : ({
        x: point.x + (positions[i].x - point.x) * fraction,
        y: point.y + (positions[i].y - point.y) * fraction,
      })), false);
      if (fraction < 1) this.animation = requestAnimationFrame(step);
    };
    this.animation = requestAnimationFrame(step);
  }

  destroy() {
    cancelAnimationFrame(this.animation); clearTimeout(this.chantTimer);
    this.resizeObserver?.disconnect();
    if (this.onResize) window.removeEventListener('resize', this.onResize);
    this.preview.destroy(); this.svg.remove();
  }
}

/* ---------------- Horse race route ---------------- */
// A schematic steppe course. Geometry is sampled by arc length, so progress maps to distance.
const ROUTE = [[105, 475], [170, 420, 140, 335, 285, 363], [430, 406, 390, 245, 532, 275], [690, 318, 637, 395, 764, 308], [840, 255, 810, 198, 884, 174]];
function sampleRoute() {
  const pts = [ROUTE[0]];
  let p0 = ROUTE[0];
  for (const [x1, y1, x2, y2, x3, y3] of ROUTE.slice(1)) {
    for (let k = 1; k <= 80; k++) {
      const t = k / 80, u = 1 - t;
      pts.push([u ** 3 * p0[0] + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t ** 3 * x3,
        u ** 3 * p0[1] + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t ** 3 * y3]);
    }
    p0 = [x3, y3];
  }
  const len = [0];
  for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return {pts, len, total: len.at(-1)};
}
const RT = sampleRoute();
export function raceRoutePoint(fraction) {
  const want = Math.max(0, Math.min(1, fraction)) * RT.total;
  const i = RT.len.findIndex(length => length >= want);
  if (i <= 0) return RT.pts[0];
  const t = (want - RT.len[i - 1]) / (RT.len[i] - RT.len[i - 1]);
  return RT.pts[i - 1].map((value, axis) => value + (RT.pts[i][axis] - value) * t);
}
function raceTangent(fraction) {
  const before = raceRoutePoint(fraction - .002), after = raceRoutePoint(fraction + .002);
  const length = Math.hypot(after[0] - before[0], after[1] - before[1]) || 1;
  return [(after[0] - before[0]) / length, (after[1] - before[1]) / length];
}

export class RaceField {
  constructor(host, {onPick}) {
    this.host = host; this.onPick = onPick; this.nodes = new Map();
    const d = 'M' + RT.pts.map(point => point.map(n => n.toFixed(1)).join(' ')).join('L'), id = 'rf' + (++uid);
    const checkpoints = [3, 6, 9, 12, 15].map(km => {
      const [x, y] = raceRoutePoint(km / 18);
      return `<g class="rf-checkpoint" transform="translate(${x} ${y})"><circle r="20"/><path d="M0 -22V-41"/><rect x="-25" y="-65" width="50" height="25" rx="7"/><text y="-48">${km} ${LABELS.km}</text></g>`;
    }).join('');
    const contours = Array.from({length: 9}, (_, i) => `<ellipse cx="290" cy="120" rx="${65 + i * 28}" ry="${25 + i * 15}" transform="rotate(-18 290 120)"/>`).join('')
      + Array.from({length: 7}, (_, i) => `<ellipse cx="730" cy="520" rx="${45 + i * 32}" ry="${15 + i * 16}" transform="rotate(-12 730 520)"/>`).join('');
    const grass = Array.from({length: 54}, (_, i) => {
      const x = 40 + (i * 173 % 920), y = 80 + (i * 83 % 500);
      return `<path d="M${x - 4} ${y}l2-5 2 5 2-7 2 7"/>`;
    }).join('');
    const spectators = Array.from({length: 27}, (_, i) => {
      const x = 903 + i % 7 * 7, y = 208 + Math.floor(i / 7) * 9;
      return `<circle cx="${x}" cy="${y}" r="2.5" fill="${['#d7b778', '#b0c8ba', '#d17d61'][i % 3]}"/>`;
    }).join('');
    this.svg = svg('0 0 1000 650', `
      <defs>
        <linearGradient id="${id}-land" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#263e35"/><stop offset=".5" stop-color="#344b38"/><stop offset="1" stop-color="#1a3430"/></linearGradient>
        <radialGradient id="${id}-hill"><stop stop-color="#72815a" stop-opacity=".28"/><stop offset="1" stop-color="#334a37" stop-opacity="0"/></radialGradient>
        <pattern id="${id}-grid" width="80" height="80" patternUnits="userSpaceOnUse"><path d="M80 0H0V80" fill="none" stroke="#d7e0c0" stroke-width=".6" opacity=".08"/></pattern>
        <pattern id="${id}-checks" width="12" height="12" patternUnits="userSpaceOnUse"><rect width="12" height="12" fill="#f8efd5"/><path d="M0 0h6v6H0zm6 6h6v6H6z" fill="#21342c"/></pattern>
      </defs>
      <rect width="1000" height="650" fill="url(#${id}-land)"/>
      <rect width="1000" height="650" fill="url(#${id}-grid)"/>
      <ellipse cx="290" cy="120" rx="310" ry="180" fill="url(#${id}-hill)"/>
      <ellipse cx="730" cy="520" rx="300" ry="160" fill="url(#${id}-hill)"/>
      <g class="rf-contours">${contours}</g><g class="rf-grass">${grass}</g>
      <path d="M-10 75C75 20 120 153 201 94S292 10 380 35 447 57 478-8" fill="none" stroke="#2d7771" stroke-width="24" opacity=".45"/>
      <path d="M-10 75C75 20 120 153 201 94S292 10 380 35 447 57 478-8" fill="none" stroke="#71a8a0" stroke-width="7" opacity=".5"/>
      <text class="rf-place" x="94" y="210">${LABELS.lang === 'mn' ? 'ТАЛЫН ХӨНДИЙ' : 'STEPPE VALLEY'}</text>
      <text class="rf-place" x="699" y="550">${LABELS.lang === 'mn' ? 'НАМ ТОЛГОД' : 'LOW HILLS'}</text>
      <path d="${d}" class="rf-route-shadow"/>
      <path d="${d}" class="rf-route-edge"/>
      <path d="${d}" class="rf-route"/>
      <path d="${d}" class="rf-route-dash"/>
      <path d="${d}" class="rf-progress" pathLength="100"/>
      ${checkpoints}
      <g transform="translate(105 475)"><path d="M-20 16L20-16" stroke="#f0dbc0" stroke-width="3"/><rect x="-36" y="35" width="72" height="29" rx="7" fill="#142c29" stroke="#82907a"/><text class="rf-gate-label" y="54">${LABELS.start}</text></g>
      ${ger(72, 547, .9)}${ger(126, 568, .65)}${flags(3, 165, 205, 522)}
      <g transform="translate(884 174)"><path d="M-21 -22L18 22" stroke="#152b2a" stroke-width="10"/><path d="M-21 -22L18 22" stroke="url(#${id}-checks)" stroke-width="7"/><path d="M-24-24v-31h39v23h-39" fill="url(#${id}-checks)" stroke="#f0dbc0"/><rect x="-38" y="-87" width="76" height="27" rx="7" fill="#dfbd78"/><text class="rf-gate-label rf-finish-label" y="-69">${LABELS.finish}</text></g>
      ${spectators}${ger(945, 154, .65)}
      <g class="rf-compass" transform="translate(943 58)"><circle r="24"/><path d="M0-18 6 12 0 7-6 12Z"/><text y="-32">N</text></g>
      <g class="rf-scale" transform="translate(46 601)"><path d="M0-5V0H${(RT.total / 9).toFixed(1)}V-5"/><text y="19">2 ${LABELS.km}</text></g>
      <path class="rf-selected-trail"/>
      <g class="rf-dots"></g>`, 'race');
    this.svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    this.layer = this.svg.querySelector('.rf-dots');
    this.svg.addEventListener('click', event => { const node = event.target.closest('.rf-dot'); if (node) this.onPick(Number(node.dataset.racer)); });
    host.replaceChildren(this.svg);
  }

  update({sorted = [], selected = 0} = {}) {
    const present = new Set(sorted.map(horse => horse.id));
    for (const [id, node] of this.nodes) if (!present.has(id)) { node.remove(); this.nodes.delete(id); }
    for (const horse of sorted) {
      let node = this.nodes.get(horse.id);
      if (!node) {
        node = document.createElementNS(NS, 'g');
        node.setAttribute('class', 'rf-dot'); node.dataset.racer = horse.id; node.setAttribute('role', 'button'); node.setAttribute('tabindex', '0');
        node.innerHTML = '<circle class="rf-hit" r="9"/><circle class="rf-halo" r="12"/><circle class="rf-body" r="3.8"/><text class="rf-num" y="-10"></text><g class="rf-tag"><rect x="-67" y="-43" width="134" height="25" rx="8"/><text y="-26"></text></g><title></title>';
        node.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); this.onPick(horse.id); } });
        this.layer.append(node); this.nodes.set(horse.id, node);
      }
      const fraction = horse.progress / 100, [tx, ty] = raceTangent(fraction), [x, y] = raceRoutePoint(fraction);
      // Small stable display offsets distinguish the pack without changing telemetry progress.
      const lane = (horse.id % 11 - 5) * 3.5, stagger = Math.floor(horse.id / 11) * 2.7;
      move(node, x - ty * lane - tx * stagger, y + tx * lane - ty * stagger);
      node.style.setProperty('--horse-color', horse.color);
      node.querySelector('.rf-num').textContent = '#' + horse.bib;
      node.querySelector('.rf-num').setAttribute('y', String(-12 - (horse.rank % 3) * 10));
      node.querySelector('.rf-tag text').textContent = LABELS.lang === 'mn' ? horse.name : horse.en;
      const label = `#${horse.bib} · ${horse.name} · ${horse.rank}/100 · ${horse.speed} km/h`;
      node.setAttribute('aria-label', label); node.querySelector('title').textContent = label;
      node.setAttribute('aria-pressed', String(horse.id === selected));
      node.classList.toggle('selected', horse.id === selected);
      node.classList.toggle('lead', horse.rank <= 5);
      node.classList.toggle('finished', horse.finishedAt !== null);
      node.querySelector('.rf-body').setAttribute('r', horse.id === selected ? '7' : horse.rank <= 5 ? '5.5' : '3.8');
    }
    const lead = sorted[0];
    this.svg.querySelector('.rf-progress').setAttribute('stroke-dasharray', `${lead?.progress ?? 0} 100`);
    const followed = sorted.find(horse => horse.id === selected), trail = this.svg.querySelector('.rf-selected-trail');
    if (followed) {
      const end = followed.progress / 100, points = Array.from({length: 25}, (_, i) => raceRoutePoint(Math.max(0, end - .065) + Math.min(end, .065) * i / 24));
      trail.setAttribute('d', 'M' + points.map(point => point.join(' ')).join('L'));
    } else trail.setAttribute('d', '');
    for (const horse of sorted.slice(0, 5)) { const node = this.nodes.get(horse.id); if (node) this.layer.append(node); }
    const chosen = this.nodes.get(selected); if (chosen) this.layer.append(chosen);
  }
}

/* ---------------- Khalkh archery: a sur wall and a projected arrow flight ---------------- */
const WALL = {x: 620, y: 330, half: 260, n: 30};
const surX = i => WALL.x - WALL.half + (i + .5) * WALL.half * 2 / WALL.n;
export function archeryTargetPoint(shot) {
  if (shot.hit) return [surX(shot.sur), WALL.y - 14];
  return [WALL.x + shot.x * WALL.half, shot.y < 0 ? WALL.y + 22 - shot.y * 46 : WALL.y - 32 - shot.y * 20];
}
function surJudge(x, flip) {
  return `<g class="af-judge" transform="translate(${x} 299) scale(${flip ? -1 : 1} 1)">
    <ellipse cy="35" rx="17" ry="4" fill="#102c27" opacity=".4"/>
    <path d="M-12 33l3-36H9l4 36z" fill="#417888"/><path d="M-10 9h20" stroke="#d4b177" stroke-width="3"/>
    <path d="M-8 33v8m16-8v8" stroke="#223e38" stroke-width="5"/>
    <circle cy="-17" r="8" fill="#d7aa79"/><path d="M-10-22q10-15 20 0z" fill="#663c39"/><path d="M0-35v6" stroke="#e6bf7a" stroke-width="2.5"/>
    <g class="af-arms"><path class="af-arm l" d="M-7-1l-16 14" stroke="#417888" stroke-width="6" stroke-linecap="round"/><path class="af-arm r" d="M7-1l16 14" stroke="#417888" stroke-width="6" stroke-linecap="round"/></g>
    <g class="af-bubble" transform="scale(${flip ? -1 : 1} 1)"><rect x="-43" y="-77" width="86" height="29" rx="11" fill="#fff0cd"/><path d="M-5-48l5 8 5-8z" fill="#fff0cd"/><text y="-57" class="af-uukhai">${esc(LABELS.uukhai)}</text></g>
  </g>`;
}
export class ArcheryField {
  constructor(host) {
    this.host = host; this.count = -1; this.key = ''; this.animationToken = 0;
    const id = 'af' + (++uid), width = WALL.half * 2 / WALL.n;
    const targets = Array.from({length: 30}, (_, i) => {
      const red = i === 14 || i === 15;
      return `<g class="af-sur" data-i="${i}" transform="translate(${surX(i)} ${WALL.y})"><g class="af-sur-body"><path d="M${-width / 2 + 1}-24h${width - 2}v23q${-width / 2 + 1}7 ${-width + 2}0z" fill="${red ? '#ac5142' : '#c0a77b'}" stroke="#6a563e" stroke-width="1"/><ellipse cy="-24" rx="${width / 2 - 1}" ry="4" fill="${red ? '#d8785a' : '#e5cf9e'}" stroke="#806445"/><path d="M${-width / 2 + 2}-15h${width - 4}m${-width + 4}8h${width - 4}" stroke="${red ? '#7c3a31' : '#8f7753'}" stroke-width="1" opacity=".8"/></g></g>`;
    }).join('');
    const grasses = Array.from({length: 48}, (_, i) => { const x = 30 + i * 137 % 940, y = 373 + i * 71 % 247; return `<path d="M${x-3} ${y}l2-7 2 7 2-5"/>`; }).join('');
    const clouds = [95, 305, 555].map((x, i) => `<path d="M${x} ${90+i*22}q35-18 66 0t65 0"/>`).join('');
    const guides = [120, 320, 520, 720, 920].map(x => `<path d="M620 350L${x} 650"/>`).join('');
    this.svg = svg('0 0 1000 650', `
      <defs>
        <linearGradient id="${id}-sky" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#173642"/><stop offset="1" stop-color="#9aa996"/></linearGradient>
        <linearGradient id="${id}-land" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#62775b"/><stop offset="1" stop-color="#2d4b3c"/></linearGradient>
        <linearGradient id="${id}-lane" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#d8c292" stop-opacity=".45"/><stop offset="1" stop-color="#c8ac75" stop-opacity=".08"/></linearGradient>
        <radialGradient id="${id}-sun"><stop stop-color="#f1dca2" stop-opacity=".23"/><stop offset="1" stop-color="#f1dca2" stop-opacity="0"/></radialGradient>
      </defs>
      <rect width="1000" height="330" fill="url(#${id}-sky)"/>
      <circle cx="835" cy="120" r="130" fill="url(#${id}-sun)"/><circle cx="835" cy="120" r="25" fill="#e6d7ae" opacity=".8"/>
      <g class="af-clouds">${clouds}</g>
      <path d="M0 250l85-55 57 22 102-70 113 90 98-60 105 53 115-70 80 55 80-52 165 63V330H0z" fill="#536e6c"/>
      <path d="M0 268l130-30 101 32 120-24 109 29 125-38 125 31 125-34 165 35v75H0z" fill="#758975"/>
      <path d="M0 302q175-44 340-4t330-4 330 3v353H0z" fill="url(#${id}-land)"/>
      ${flags(9, 360, 925, 285)}${ger(80, 320, .8)}${ger(141, 329, .6)}
      <g class="af-ground-lines">${guides}<path d="M0 425q500-37 1000 0M0 525q500-56 1000 0M0 625q500-75 1000 0"/></g>
      <g class="af-grasses">${grasses}</g>
      <path d="M220 650L365 355H875L485 650Z" fill="url(#${id}-lane)"/>
      <path d="M325 595L618 357" class="af-distance-line"/>
      <g transform="translate(430 512) rotate(-39)"><rect x="-48" y="-17" width="96" height="29" rx="8" fill="#203d35" opacity=".9"/><text class="af-distance-label" y="2">75 ${LABELS.m}</text></g>
      <ellipse cx="620" cy="344" rx="300" ry="15" fill="#17342a" opacity=".4"/>
      <path d="M342 311h556v28H342z" fill="#7d694d"/><path d="M342 311h556l-10-12H351z" fill="#b29a6b"/><path d="M342 324h556" stroke="#594d3a" stroke-width="3"/>
      <rect x="350" y="331" width="540" height="9" rx="2" fill="#d0b888"/>
      <g class="af-surs">${targets}</g>
      <g class="af-target-frame"><path d="M338 291v-14h22m520 0h22v14M338 343v14h22m520 0h22v-14"/><text x="620" y="259">${LABELS.lang === 'mn' ? 'ХАЛХ СУР · 30 СУР' : 'KHALKH SUR · 30 TARGETS'}</text></g>
      ${surJudge(307, false)}${surJudge(937, true)}
      <g class="af-marks"></g>
      <g class="af-archer">
        <ellipse cx="205" cy="620" rx="75" ry="13" fill="#132c27" opacity=".45"/>
        <path d="M160 611l13-89h56l15 89" fill="#314a43"/><path d="M161 608h28v14h-38q-2-9 10-14m58 0h28l11 14h-39z" fill="#26312b"/>
        <path d="M161 544l12-106q30-22 65 3l11 102q-43 23-88 1" class="af-deel"/><path d="M170 487q32 9 70 0" stroke="#d5b67c" stroke-width="7"/>
        <path d="M170 500l-8 41m75-41 10 43" stroke="#d5b67c" stroke-width="2" opacity=".7"/>
        <path d="M185 444l4-30h27l7 30z" fill="#c49a72"/><circle cx="202" cy="396" r="24" fill="#c49a72"/>
        <path d="M176 393q3-42 50-7l-3 14q-22-14-47-7" fill="#283e3d"/><path d="M175 384q25-37 53 0" stroke="#d0ad6b" stroke-width="3" fill="#31544f"/><path d="M202 367v-16" stroke="#d0ad6b" stroke-width="4"/>
        <path d="M225 443l69-8m-110 8 69 8" stroke="#c49a72" stroke-width="13" stroke-linecap="round"/>
        <path d="M294 359q41 76 0 152" fill="none" stroke="#5e3d25" stroke-width="9" stroke-linecap="round"/><path d="M294 359q30 76 0 152" fill="none" stroke="#c8a36c" stroke-width="3"/>
        <path class="af-string" d="M294 359L265 437L294 511" fill="none" stroke="#e1d7b8" stroke-width="1.8"/>
        <path class="af-nocked" d="M258 438L337 430" stroke="#3d3424" stroke-width="3"/>
        <g transform="translate(147 459) rotate(-14)"><rect width="18" height="74" rx="7" fill="#825a3d"/><path d="M4 10V-28m6 38V-35m5 45V-25" stroke="#d7c394" stroke-width="2"/></g>
      </g>
      <g class="af-flight-trail"></g><g class="af-flight"></g>
      <g class="af-actor-card" transform="translate(144 552)"><rect width="200" height="48" rx="9"/><text x="13" y="19" class="af-actor-kicker">${LABELS.lang === 'mn' ? 'ХАРВААЧ' : 'ARCHER'}</text><text x="13" y="37" class="af-actor-name"></text></g>`, 'archery');
    this.svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    this.marks = this.svg.querySelector('.af-marks'); this.flight = this.svg.querySelector('.af-flight');
    this.trail = this.svg.querySelector('.af-flight-trail'); this.judges = [...this.svg.querySelectorAll('.af-judge')];
    host.replaceChildren(this.svg);
  }
  mark(shot, fresh) {
    const [x, y] = archeryTargetPoint(shot), mark = document.createElementNS(NS, 'g');
    mark.setAttribute('class', 'af-mark ' + (shot.hit ? 'hit' : 'miss') + (fresh ? ' new' : ''));
    mark.setAttribute('transform', `translate(${x} ${y})`);
    mark.innerHTML = shot.hit ? '<circle class="af-flash" r="13"/><circle class="af-impact-ring" r="8"/><path d="M0 0l-16 15" stroke="#e9d3a1" stroke-width="2"/>'
      : '<circle r="9" class="af-miss-ring"/><path d="M-4-4l8 8m-8 0 8-8" stroke="#ed9073" stroke-width="2"/>';
    this.marks.append(mark);
  }
  knock(index) {
    const target = this.svg.querySelector(`.af-sur[data-i="${index}"]`);
    target.classList.remove('knock'); void target.getBBox(); target.classList.add('knock');
    clearTimeout(target._timer); target._timer = setTimeout(() => target.classList.remove('knock'), 1400);
    this.judges.forEach(judge => { judge.classList.add('cheer'); clearTimeout(judge._timer); judge._timer = setTimeout(() => judge.classList.remove('cheer'), 1450); });
  }
  fly(shot, done) {
    const [x1, y1] = archeryTargetPoint(shot), x0 = 321, y0 = 434, cx = (x0 + x1) / 2, cy = Math.min(y0, y1) - 150;
    const path = document.createElementNS(NS, 'path'); path.setAttribute('d', `M${x0} ${y0}Q${cx} ${cy} ${x1} ${y1}`); this.trail.replaceChildren(path);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return done();
    const arrow = document.createElementNS(NS, 'g');
    arrow.innerHTML = '<path d="M-23 0h29" stroke="#fff0bf" stroke-width="2.5"/><path d="M6 0l-7-4v8z" fill="#edd7a4"/><path d="M-21 0l-6-4m6 4-6 4" stroke="#d98767" stroke-width="2"/>';
    this.flight.append(arrow); this.svg.classList.add('shooting');
    const started = performance.now(), token = ++this.animationToken;
    const step = now => {
      if (token !== this.animationToken || !this.svg.isConnected) return;
      const t = Math.min(1, (now - started) / 700), u = 1 - t;
      const x = u*u*x0 + 2*u*t*cx + t*t*x1, y = u*u*y0 + 2*u*t*cy + t*t*y1;
      const dx = 2*u*(cx-x0)+2*t*(x1-cx), dy = 2*u*(cy-y0)+2*t*(y1-cy);
      arrow.setAttribute('transform', `translate(${x} ${y}) rotate(${Math.atan2(dy,dx)*180/Math.PI}) scale(${1-t*.35})`);
      if (t < 1) this.animation = requestAnimationFrame(step);
      else { arrow.remove(); this.svg.classList.remove('shooting'); done(); }
    };
    this.animation = requestAnimationFrame(step);
  }
  update(state) {
    if (!state) return;
    this.svg.setAttribute('viewBox', state.cameraMode === 'target' ? '250 150 750 487.5' : '0 0 1000 650');
    this.svg.dataset.camera = state.cameraMode ?? 'field';
    this.svg.dataset.gender = state.gender;
    this.svg.querySelector('.af-distance-label').textContent = state.distance + ' ' + LABELS.m;
    const last = state.shots.at(-1), shooter = state.archers.find(a => a.id === last?.archer) ?? state.current ?? state.winner;
    this.svg.querySelector('.af-actor-name').textContent = shooter ? (LABELS.lang === 'mn' ? shooter.name : shooter.en) : '';
    const newRun = this.key !== state.runId;
    if (newRun) {
      this.key = state.runId; this.count = -1; this.marks.replaceChildren(); this.trail.replaceChildren();
      this.svg.querySelectorAll('.af-sur.knock, .af-judge.cheer').forEach(node => { clearTimeout(node._timer); node.classList.remove('knock', 'cheer'); });
    }
    if (this.count === state.completedShots) return;
    const fresh = !newRun && this.count >= 0 && state.completedShots > this.count;
    this.count = state.completedShots; this.animationToken++; cancelAnimationFrame(this.animation); this.flight.replaceChildren(); this.svg.classList.remove('shooting');
    this.marks.replaceChildren();
    const volley = state.volley ?? [], key = this.group = `${state.runId}-${last?.archer}-${last?.round}`;
    volley.slice(0, fresh ? -1 : volley.length).forEach(shot => this.mark(shot, false));
    if (last && fresh) this.fly(last, () => { if (this.group !== key) return; this.mark(last, true); if (last.hit) this.knock(last.sur); });
  }
}
