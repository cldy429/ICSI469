// NAADAM — нүүр хуудас, бөхийн профайл, талбайн дүрслэл, дуу ба үзэгчдийн сэтгэгдэл.
// app.js-ийн 'naadam:*' үйл явдлуудыг сонсож ажиллана.
import {PHOTOS, WRESTLING_RANKS, SOURCES} from './data.js';
import {LEGENDS, getWrestler, cachedWrestler, prefetchWrestlers} from './wrestlers.js';
import {WrestlingTrackingField, RaceField, ArcheryField, setFieldLabels} from './field.js';
import {WrestlingTracker} from './wrestling.js';
import {mergeComments, visibleComments} from './comments.js';
import {sportIcon, knotMark} from './identity.js';
import {raceGroup} from './racing.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const lang = () => (document.documentElement.dataset.lang || 'mn') === 'mn' ? 'mn' : 'en';
const t = (mn, en) => lang() === 'mn' ? mn : en;
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const hasServer = location.protocol.startsWith('http');
const legendName = l => lang() === 'mn' ? l.name : l.en;
const initials = l => { const given = l.name.split(' ').pop(), parts = given.split('-'); return parts.length > 1 ? parts.map(p => p[0]).join('') : given.slice(0, 2); };
const AVATAR_COLORS = [['#e0524a', '#7a1f2b'], ['#3d8bd4', '#173e63'], ['#e8b86a', '#9a5b1e'], ['#5cc98a', '#1f5e44'], ['#b07ad8', '#4a2468'], ['#f08a4b', '#8a3a12'], ['#4fc1c9', '#145a63'], ['#d8697f', '#6b2133']];
const avatar = (i, cls = '') => {
  const [c1, c2] = AVATAR_COLORS[i % AVATAR_COLORS.length];
  const wrestler = getWrestler(i), photo = wrestler?.photo;
  return photo ? `<span class="lv-avatar has-photo ${cls}" style="--c1:${c1};--c2:${c2}" role="img" aria-label="${esc(legendName(wrestler))}"><span aria-hidden="true">${esc(initials(wrestler))}</span><img src="${esc(photo.src)}" alt="" loading="lazy"/></span>`
    : `<span class="lv-avatar ${cls}" style="--c1:${c1};--c2:${c2}">${wrestler ? esc(initials(wrestler)) : '…'}</span>`;
};
document.addEventListener('error', event => {
  if (event.target.matches?.('.lv-avatar img')) event.target.remove();
}, true);
const last = name => window.naadamLast?.[name];

/* ---------------- Sound (WebAudio, no files) ---------------- */
const sound = {
  ctx: null,
  get on() { return $('#sound-toggle')?.getAttribute('aria-pressed') === 'true'; },
  ac() { this.ctx ||= new (window.AudioContext || window.webkitAudioContext)(); return this.ctx; },
  noise(dur, {freq = 1000, q = .7, type = 'bandpass', gain = .2, attack = .01, sweep = null, when = 0} = {}) {
    if (!this.on) return;
    try {
      const ac = this.ac(), now = ac.currentTime + when;
      const buf = ac.createBuffer(1, Math.ceil(ac.sampleRate * dur), ac.sampleRate);
      const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
      src.buffer = buf; f.type = type; f.frequency.setValueAtTime(freq, now); f.Q.value = q;
      if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, now + dur);
      g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(gain, now + attack); g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      src.connect(f); f.connect(g); g.connect(ac.destination); src.start(now); src.stop(now + dur);
    } catch {}
  },
  tone(freq, dur, {type = 'sine', gain = .12, when = 0, slide = null} = {}) {
    if (!this.on) return;
    try {
      const ac = this.ac(), now = ac.currentTime + when, o = ac.createOscillator(), g = ac.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, now); if (slide) o.frequency.exponentialRampToValueAtTime(slide, now + dur);
      g.gain.setValueAtTime(gain, now); g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      o.connect(g); g.connect(ac.destination); o.start(now); o.stop(now + dur);
    } catch {}
  },
  cheer(big = false) {
    // Crowd roar: layered noise swells + a short "уухай" horn.
    this.noise(big ? 3.2 : 2, {freq: 900, q: .4, gain: big ? .35 : .22, attack: .35});
    this.noise(big ? 2.6 : 1.6, {freq: 2200, q: .6, gain: .12, attack: .25, when: .1});
    [392, 494, 587].forEach((f, i) => this.tone(f, .5, {type: 'triangle', gain: .05, when: .15 + i * .12}));
  },
  whoosh() { this.noise(.45, {freq: 600, sweep: 3200, q: 2, gain: .25}); },
  thud() { this.tone(110, .25, {gain: .3, slide: 50}); this.noise(.12, {freq: 400, type: 'lowpass', gain: .2}); },
  hoof(when = 0) { this.noise(.07, {freq: 180, type: 'lowpass', gain: .35, when}); this.tone(75, .08, {gain: .12, when}); },
};
let hoofTimer = null, racePaused = false;
function updateHooves() {
  const run = sound.on && window.naadamApp?.page === 'racing' && !racePaused && !document.hidden;
  if (run && !hoofTimer) hoofTimer = setInterval(() => { [0, .09, .17].forEach(w => sound.hoof(w)); }, 420);
  if (!run && hoofTimer) { clearInterval(hoofTimer); hoofTimer = null; }
}
$('#sound-toggle')?.addEventListener('click', () => {
  if (sound.on) {
    try { sound.ac().resume().catch(() => {}); } catch {}
  }
  setTimeout(updateHooves, 0);
});
document.addEventListener('visibilitychange', updateHooves);
window.addEventListener('hashchange', () => setTimeout(updateHooves, 50));

/* ---------------- Home: three fields, one concise participant directory ---------------- */
const HOME_SPORTS = [
  {id: 'wrestling', number: '01', name: ['Бөхийн барилдаан', 'Wrestling'], photo: {...PHOTOS.wrestlers, src: './assets/naadam-wrestlers.jpg'}, detail: ['512 бөх · 9 даваа', '512 wrestlers · 9 rounds']},
  {id: 'racing', number: '02', name: ['Хурдан морь', 'Horse racing'], photo: {...PHOTOS.race, src: './assets/naadam-race.jpg'}, detail: ['100 морь · Уралдааны зам', '100 horses · Race route']},
  {id: 'archery', number: '03', name: ['Сур харваа', 'Archery'], photo: {...PHOTOS.archer, src: './assets/naadam-archer.jpg'}, detail: ['50 харваач · Халх сур', '50 archers · Khalkh sur']},
];
function buildHero() {
  const host = $('#home-hero'); if (!host) return;
  const photo = HOME_SPORTS[0].photo;
  host.innerHTML = `<div class="na-home-hero">
    <div class="na-hero-copy">
      <p class="na-eyebrow">${knotMark()} ${t('МОНГОЛ ТҮМНИЙ ИХ БАЯР', 'THE FESTIVAL OF MONGOLIA')}</p>
      <h1 id="home-title">${t('Эрийн гурван<br/><em>наадам.</em>', 'The three<br/><em>Naadam games.</em>')}</h1>
      <p class="na-hero-description">${t('Бөх, хурдан морь, сур харваагаа нэг талбайгаас дагаарай.', 'Follow wrestling, horse racing and archery in one place.')}</p>
      <div class="na-hero-actions"><a class="na-button na-button-primary" href="#live">${t('Наадмын талбай', 'Enter the arena')} <span aria-hidden="true">↗</span></a><button class="na-text-link" type="button" data-home-scroll>${t('Төрлөө сонгох', 'Choose a sport')} <span aria-hidden="true">↓</span></button></div>
    </div>
    <figure class="na-hero-figure"><div class="na-photo-frame"><img src="${photo.src}" width="1280" height="850" alt="${t('Наадмын талбайд барилдаж буй хоёр бөх', 'Two wrestlers competing at Naadam')}" fetchpriority="high"/><span class="na-photo-seal" lang="mn-Mong" aria-hidden="true">ᠮᠣᠩᠭᠣᠯ</span></div><figcaption><span>${t('Наадмын талбайд', 'On the Naadam field')}</span><a href="${photo.page}" target="_blank" rel="noopener">${photo.author} · ${photo.license} ↗</a></figcaption></figure>
  </div>`;
  $('[data-home-scroll]', host).onclick = () => $('#home-sports').scrollIntoView({behavior: reduced ? 'auto' : 'smooth', block: 'start'});
}
function buildHomeSections() {
  const sports = $('#home-sports'), directory = $('#home-directory'), talk = $('#home-discussion');
  sports.innerHTML = `<div class="na-section-heading"><div><span class="na-eyebrow">${t('ГУРВАН ТӨРӨЛ', 'THREE DISCIPLINES')}</span><h2>${t('Талбайгаа сонгоорой.', 'Choose your field.')}</h2></div><p>${t('Явц, оролцогчид, үр дүн.', 'Progress, participants, results.')}</p></div><div class="na-sport-grid">${HOME_SPORTS.map(sport => `<a class="na-sport-card" href="#${sport.id}"><div class="na-sport-photo"><img src="${sport.photo.src}" width="1280" height="850" loading="lazy" alt="${t(...sport.name)}"/><span class="na-sport-number">${sport.number}</span></div><div class="na-sport-card-title">${sportIcon(sport.id)}<h3>${t(...sport.name)}</h3><span class="na-entry-arrow" aria-hidden="true">↗</span></div><p>${t(...sport.detail)}</p></a>`).join('')}</div>`;
  directory.innerHTML = `<div class="na-section-heading"><div><span class="na-eyebrow">${t('БӨХЧҮҮДИЙН ЛАВЛАХ', 'WRESTLER DIRECTORY')}</span><h2>${t('Аваргуудтай танилцах', 'Meet the champions')}</h2></div><p>${t('Нэр дээр дарж мэдээллийг үзнэ.', 'Select a name to see a profile.')}</p></div><div class="na-champion-list">${LEGENDS.map((person, i) => `<button type="button" class="na-champion" data-legend="${person.id ?? i}"><span class="na-directory-number">${String(i + 1).padStart(2, '0')}</span><span><b>${esc(legendName(person))}</b><small>${esc(t(person.title.mn, person.title.en))}</small></span><span class="na-entry-arrow" aria-hidden="true">↗</span></button>`).join('')}</div>`;
  $$('[data-legend]', directory).forEach(button => {
    const id = Number(button.dataset.legend); button.onclick = () => openProfile(id);
    const prepare = () => prefetchWrestlers([id]).catch(() => {}); button.onpointerenter = prepare; button.onfocus = prepare;
  });
  talk.innerHTML = `<details class="na-discussion"><summary>${t('Үзэгчдийн сэтгэгдэл', 'From the spectators')} <span>${t('Унших, бичих', 'Read & write')}</span></summary><div class="na-discussion-body" data-comments="home"></div></details>`;
  mountComments($('[data-comments]', talk), 'home');
  buildCredits();
}
function buildCredits() {
  $('.na-sources')?.remove();
  const box = el(`<details class="na-sources"><summary>${t('Зураг, мэдээллийн эх сурвалж', 'Photos & sources')}</summary><div>${HOME_SPORTS.map(sport => `<p><a href="${sport.photo.page}" target="_blank" rel="noopener">${t(...sport.name)} — ${sport.photo.author}</a> · ${sport.photo.license}</p>`).join('')}<p><a href="${SOURCES.wrestling}" target="_blank" rel="noopener">${t('Бөхчүүдийн мэдээлэл · Wikipedia', 'Wrestler information · Wikipedia')}</a></p></div></details>`);
  $('.site-footer').before(box);
}

/* ---------------- Comments ---------------- */
const commentBoxes = new Set();
let commentCache = [];
const TOPIC_LABEL = {home: ['Ерөнхий', 'General'], live: ['Live', 'Live'], wrestling: ['Бөх', 'Wrestling'], racing: ['Морь', 'Racing'], archery: ['Сур', 'Archery']};
function timeAgo(iso) {
  const s = Math.max(1, (Date.now() - new Date(iso)) / 1000);
  if (s < 60) return t('саяхан', 'just now');
  if (s < 3600) return Math.floor(s / 60) + t(' мин өмнө', 'm ago');
  if (s < 86400) return Math.floor(s / 3600) + t(' цагийн өмнө', 'h ago');
  return Math.floor(s / 86400) + t(' өдрийн өмнө', 'd ago');
}
function colorIndex(name) { let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % AVATAR_COLORS.length; }
function commentHtml(c) {
  const [c1, c2] = AVATAR_COLORS[colorIndex(c.name)];
  const liked = (store.get('naadam-liked') || '').includes(c.id);
  return `<div class="lv-comment" data-id="${esc(c.id)}">
    <span class="lv-avatar" style="--c1:${c1};--c2:${c2}">${esc([...c.name][0] || '?')}</span>
    <div><b>${esc(c.name)}</b><span class="lv-topic">#${esc(t(...(TOPIC_LABEL[c.topic] || TOPIC_LABEL.home)))}</span><time>${timeAgo(c.at)}</time><p>${esc(c.text)}</p></div>
    <button type="button" class="lv-like ${liked ? 'on' : ''}" data-like="${esc(c.id)}">♥ ${c.likes || 0}</button>
  </div>`;
}
function renderCommentBox(box) {
  if (!box.isConnected) { commentBoxes.delete(box); return; }
  const filter = box.dataset.commentFilter || 'all';
  const list = visibleComments(commentCache, filter);
  const ul = $('.lv-list', box); if (!ul) return;
  ul.innerHTML = list.length ? list.map(commentHtml).join('') : `<div class="lv-empty">${filter === 'all'
    ? t('Анхны сэтгэгдлээ үлдээгээрэй.', 'Leave the first comment.')
    : t('Энэ хэсэгт сэтгэгдэл алга. Бүх сэтгэгдлийг «Бүгд» дээрээс хараарай.', 'No comments in this section. Select All to see every comment.')}</div>`;
  $$('[data-comment-filter]', box).forEach(button => button.setAttribute('aria-pressed', String(button.dataset.commentFilter === filter)));
  $$('[data-like]', ul).forEach(b => b.addEventListener('click', () => likeComment(b.dataset.like)));
}
function mountComments(box, topic) {
  if (!box) return;
  box.dataset.comments = topic;
  box.dataset.commentFilter = 'all';
  box.innerHTML = `<div class="lv-comments">
    <form class="lv-panel lv-form">
      <input name="name" aria-label="${t('Таны нэр', 'Your name')}" maxlength="32" placeholder="${t('Таны нэр', 'Your name')}" value="${esc(store.get('naadam-name') || '')}" />
      <textarea name="text" aria-label="${t('Сэтгэгдэл', 'Comment')}" minlength="2" maxlength="280" required placeholder="${t('Сэтгэгдлээ бичээрэй…', 'Leave a comment…')}"></textarea>
      <div class="lv-form-foot"><span class="lv-status" role="status">${hasServer ? t('Сэтгэгдлээ бичээрэй', 'Leave a comment') : t('Офлайн горим', 'Offline mode')}</span><button class="lv-btn red" type="submit">${t('Илгээх', 'Post')} ↗</button></div>
    </form>
    <div class="lv-panel">
      <div class="lv-comment-filters" role="group" aria-label="${t('Сэтгэгдэл шүүх', 'Filter comments')}">
        <button type="button" data-comment-filter="all" aria-pressed="true">${t('Бүгд', 'All')}</button>
        <button type="button" data-comment-filter="${topic}" aria-pressed="false">${t(...TOPIC_LABEL[topic])}</button>
      </div>
      <div class="lv-list" role="log" aria-live="polite"></div>
    </div>
  </div>`;
  const form = $('form', box);
  const nameInput = form.elements.namedItem('name'), textInput = form.elements.namedItem('text');
  const status = $('.lv-status', form);
  $$('[data-comment-filter]', box).forEach(button => button.addEventListener('click', () => {
    box.dataset.commentFilter = button.dataset.commentFilter;
    renderCommentBox(box);
  }));
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const name = nameInput.value.trim().slice(0, 32) || t('Зочин', 'Guest'), text = textInput.value.trim().slice(0, 280);
    if (text.length < 2) {
      status.textContent = t('Сэтгэгдэл дор хаяж 2 тэмдэгттэй байна.', 'Please enter at least 2 characters.');
      return;
    }
    store.set('naadam-name', name);
    const btn = $('button[type=submit]', form); btn.disabled = true;
    status.textContent = t('Илгээж байна…', 'Posting…');
    let saved = null;
    if (hasServer) {
      try {
        const r = await fetch('/api/comments', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({name, text, topic})});
        if (!r.ok) $('.lv-status', form).textContent = r.status === 429
          ? t('Түр хүлээгээд дахин илгээнэ үү.', 'Please wait a moment.')
          : t('Илгээгдсэнгүй. Дахин оролдоно уу.', 'Could not post. Please try again.');
        if (r.ok) saved = await r.json();
      } catch { $('.lv-status', form).textContent = t('Илгээгдсэнгүй. Дахин оролдоно уу.', 'Could not post. Please try again.'); }
    }
    if (!saved && !hasServer) { saved = {id: Date.now().toString(36), name, text, topic, at: new Date().toISOString(), likes: 0}; saveLocal(saved); }
    if (saved) {
      addComment(saved);
      textInput.value = '';
      status.textContent = t('✓ Сэтгэгдэл нэмэгдлээ', '✓ Comment posted');
      $('.lv-list', box).scrollTop = 0;
      sound.tone(740, .1);
    }
    setTimeout(() => { btn.disabled = false; }, 1200);
  });
  commentBoxes.add(box);
  renderCommentBox(box);
}
function addComment(c) { commentCache = mergeComments(commentCache, [c]); commentBoxes.forEach(renderCommentBox); }
function saveLocal(c) { try { const a = JSON.parse(store.get('naadam-comments') || '[]'); a.push(c); store.set('naadam-comments', JSON.stringify(a.slice(-100))); } catch {} }
async function likeComment(id) {
  const liked = store.get('naadam-liked') || '';
  if (liked.includes(id)) return;
  let updated;
  if (hasServer) {
    try {
      const response = await fetch(`/api/comments/${encodeURIComponent(id)}/like`, {method: 'POST'});
      if (!response.ok) return;
      updated = await response.json();
    } catch { return; }
  }
  store.set('naadam-liked', liked + ',' + id);
  const c = commentCache.find(x => x.id === id); if (c) c.likes = updated ? updated.likes : (c.likes || 0) + 1;
  commentBoxes.forEach(renderCommentBox);
}
async function refreshComments() {
  try {
    const response = await fetch('/api/comments');
    if (!response.ok) return;
    const comments = await response.json();
    if (Array.isArray(comments)) { commentCache = mergeComments(commentCache, comments); commentBoxes.forEach(renderCommentBox); }
  } catch {}
}
async function loadComments() {
  if (hasServer) {
    await refreshComments();
    try {
      const es = new EventSource('/api/events');
      es.onopen = refreshComments;
      es.onmessage = ev => {
        try {
          const p = JSON.parse(ev.data);
          if (p.type === 'comment') addComment(p.comment);
          if (p.type === 'like') { const c = commentCache.find(x => x.id === p.id); if (c) { c.likes = p.likes; commentBoxes.forEach(renderCommentBox); } }
        } catch {}
      };
    } catch {}
  } else {
    try { commentCache = JSON.parse(store.get('naadam-comments') || '[]'); } catch { commentCache = []; }
  }
  commentBoxes.forEach(renderCommentBox);
}

/* ---------------- Sport fields ---------------- */
const fields = {};
const pickRacer = i => window.naadamApp?.selectRacer(i);
const raceOptions = {onPick: pickRacer, onPack: index => window.naadamApp?.selectPack(index)};
function buildSportPages() {
  const rf = $('#race-field');
  fields.race?.destroy();
  if (rf) { fields.race = new RaceField(rf, raceOptions); if (last('race')) fields.race.update(last('race')); }
  const af = $('#archery-field');
  if (af) { fields.archery = new ArcheryField(af); fields.archery.update(last('archery')); }
}

/* ---------------- Wrestling profiles ---------------- */
let drawer = null, drawerCleanup = null, profileRequest = 0;
function mountProfile(node) {
  const returnFocus = drawer?.returnFocus ?? document.activeElement;
  drawerCleanup?.();
  drawer?.remove();
  drawer = node;
  node.returnFocus = returnFocus;
  document.body.append(node);
  const close = () => {
    if (drawer !== node) return;
    profileRequest++;
    drawerCleanup?.();
    drawerCleanup = null;
    drawer = null;
    node.classList.remove('open');
    setTimeout(() => node.remove(), 500);
    if (returnFocus?.isConnected) returnFocus.focus({preventScroll: true});
  };
  const onKey = event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
    if (event.key === 'Tab') {
      const buttons = $$('button:not(:disabled), a[href]', node);
      const target = event.shiftKey && document.activeElement === buttons[0] ? buttons.at(-1)
        : !event.shiftKey && document.activeElement === buttons.at(-1) ? buttons[0] : null;
      if (target) { event.preventDefault(); target.focus(); }
    }
  };
  $('.lv-close', node).onclick = close;
  $('.lv-backdrop', node).onclick = close;
  document.addEventListener('keydown', onKey, true);
  drawerCleanup = () => document.removeEventListener('keydown', onKey, true);
  requestAnimationFrame(() => {
    if (drawer !== node) return;
    node.classList.add('open');
    $('.lv-close', node).focus();
  });
  return close;
}

function profileState(i, error = false) {
  const wrestler = getWrestler(i);
  const node = el(`<div class="lv-drawer-wrap" role="dialog" aria-modal="true" aria-label="${t('Бөхийн мэдээлэл', 'Wrestler profile')}" data-profile-state="${error ? 'error' : 'loading'}">
    <div class="lv-backdrop"></div><aside class="lv-drawer"><div class="lv-drawer-hero">
      <button type="button" class="lv-close" aria-label="${t('Хаах', 'Close')}">✕</button>
      <h3>${esc(wrestler ? legendName(wrestler) : t('Бөхийн мэдээлэл', 'Wrestler profile'))}</h3>
    </div><div class="lv-drawer-body"><p role="status">${error ? t('Мэдээллийг татаж чадсангүй.', 'Could not load this profile.') : t('Мэдээллийг бэлдэж байна…', 'Preparing the profile…')}</p>
      ${error ? `<button type="button" class="lv-btn ghost" data-profile-retry>${t('Дахин оролдох', 'Try again')}</button>` : ''}
    </div></aside></div>`);
  mountProfile(node);
  $('[data-profile-retry]', node)?.addEventListener('click', () => openProfile(i));
}

async function openProfile(i) {
  const request = ++profileRequest;
  if (!cachedWrestler(i)) {
    profileState(i);
    try { await prefetchWrestlers([i]); }
    catch {
      if (request === profileRequest) profileState(i, true);
      return;
    }
  }
  if (request !== profileRequest) return;
  renderProfile(i);
}

function renderProfile(i) {
  const l = cachedWrestler(i); if (!l) return;
  const activeBout = wrestlingTracker.packet?.bouts.find(bout => bout.phase !== 'finished' && bout.wrestlers.some(w => w.id === i));
  const opp = activeBout?.wrestlers.find(w => w.id !== i)?.id, inNext = Boolean(activeBout);
  const pathHtml = (l.path || []).map(([level, year, mn, en]) => `<li class="lv-step ${level}"><i></i><span><b>${esc(t(mn, en))}</b><small>${year ?? '—'} · ${t({sum: 'Сумын', aimag: 'Аймгийн', state: 'Улсын'}[level], {sum: 'Sum', aimag: 'Aimag', state: 'State'}[level])} ${t('наадам', 'Naadam')}</small></span></li>`).join('');
  const node = el(`<div class="lv-drawer-wrap" role="dialog" aria-modal="true" aria-label="${esc(legendName(l))}" data-wrestler-id="${i}" data-profile-state="ready">
    <div class="lv-backdrop"></div>
    <aside class="lv-drawer">
      <div class="lv-drawer-hero" style="--hero:url('${(l.photo || PHOTOS.wrestlers).src}')">
        <button type="button" class="lv-close" aria-label="${t('Хаах', 'Close')}">✕</button>
        ${avatar(i, 'lv-avatar-xl')}
        <h3>${esc(legendName(l))}</h3>
        ${l.isDemo ? `<p class="lv-demo-profile">${t('Зохиомол демо бөх', 'Fictional demo wrestler')}</p>` : ''}
        <p><span class="lv-rank-chip">${esc(t(l.title.mn, l.title.en))}</span> ${esc(lang() === 'mn' ? l.full : l.en)}</p>
        ${l.photo ? `<span class="lv-photo-credit">📷 <a href="${l.photo.page}" target="_blank" rel="noopener">${esc(l.photo.author)}</a> · ${l.photo.license}</span>`
          : `<span class="lv-photo-credit">${t('Чөлөөт лицензтэй хөрөг олдсонгүй · Ард: наадмын бөх', 'No free-licence portrait found · Background: Naadam wrestlers')} (${esc(PHOTOS.wrestlers.author)}, ${PHOTOS.wrestlers.license})</span>`}
      </div>
      <div class="lv-drawer-body lv-reveal">
        <div class="lv-kpis">
          <div><b>${l.wins}</b><small>${t('Улсын түрүү', 'State titles')}</small></div>
          <div><b>${l.runnerUp}</b><small>${t('Үзүүр', 'Runner-up')}</small></div>
        </div>
        <div class="lv-facts">
          <div><small>${t('ТӨРСӨН', 'BORN')}</small><b>${l.born ?? '—'}</b></div>
          <div><small>${t('НУТАГ', 'HOMETOWN')}</small><b>${esc(t(l.home.mn, l.home.en))}</b></div>
          <div><small>${t('УЛСАД ТҮРҮҮЛСЭН', 'STATE TITLES')}</small><b>${esc(l.years)}</b></div>
        </div>
        <div><h4>${t('ЦОЛНЫ ЗАМ', 'TITLE PATH')}</h4><ol class="lv-path">${pathHtml}</ol></div>
        <div><h4>${t('СУМ, АЙМГИЙН НААДАМ', 'SUM & AIMAG NAADAM')}</h4><p>${esc(t(l.local.mn, l.local.en))}</p></div>
        <div><h4>${t('ОНЦЛОХ', 'HIGHLIGHT')}</h4><p>${esc(l.note[lang()])}</p></div>
        <div><h4>${t('ШАГНАЛ, БУСАД АМЖИЛТ', 'AWARDS & MORE')}</h4><p>${esc(t(l.awards.mn, l.awards.en))}</p></div>
        ${inNext ? `<div><h4>${t('ОДООГИЙН БАРИЛДААН', 'CURRENT BOUT')}</h4><p>${t('Өрсөлдөгч', 'Opponent')}: <b>${esc(legendName(getWrestler(opp)))}</b></p>
</div>` : ''}
        <button type="button" class="lv-btn red lv-watch" data-live="${i}"><i></i>${t('Live үзэх', 'Watch live')} →</button>
        ${l.wiki ? `<p class="lv-src">${t('Эх сурвалж', 'Source')}: <a href="${l.wiki}" target="_blank" rel="noopener">${t('Википедиа', 'Wikipedia (mn)')} — ${esc(l.full)}</a> · <a href="${SOURCES.wrestling}" target="_blank" rel="noopener">Wikipedia — Mongolian wrestling</a></p>` : ''}
      </div>
    </aside>
  </div>`);
  const close = mountProfile(node);
  $('[data-live]', node)?.addEventListener('click', () => { close(); watchLive(i); });
  sound.tone(520, .08);
}

/* ---------------- Racing: shared map + finish podium ---------------- */
function raceWrap() { return $('#race-field')?.closest('.canvas-wrap'); }
window.addEventListener('naadam:race', e => {
  racePaused = e.detail.paused; updateHooves();
  fields.race?.update(e.detail);
});
window.addEventListener('naadam:race-finish', e => {
  const wrap = raceWrap(); if (!wrap) return;
  const [first, second, third] = e.detail.podium;
  $('.lv-podium', wrap)?.remove();
  const box = el(`<div class="lv-podium"><div>
    <h3>🏁 ${t('Барианд ирлээ!', 'Finish!')}</h3>
    <div class="lv-podium-steps">
      <div><b>2</b><span>${esc(second?.name || '')}</span><br/><small>${esc(second?.rider || '')}</small></div>
      <div><b>🥇 1</b><span>${esc(first?.name || '')}</span><br/><small>${esc(first?.rider || '')}</small></div>
      <div><b>3</b><span>${esc(third?.name || '')}</span><br/><small>${esc(third?.rider || '')}</small></div>
    </div></div></div>`);
  wrap.append(box);
  requestAnimationFrame(() => box.classList.add('on'));
  sound.cheer(true);
  setTimeout(() => { box.classList.remove('on'); setTimeout(() => box.remove(), 500); }, 4500);
});

/* ---------------- Archery: whoosh, thud, "Уухай!" ---------------- */
window.addEventListener('naadam:archery', e => fields.archery?.update(e.detail));
const archeryVisible = () => window.naadamApp?.page === 'archery' || window.naadamApp?.page === 'live' && liveTab === 'archery';
window.addEventListener('naadam:shot', e => {
  if (!archeryVisible()) return;
  sound.whoosh();
  setTimeout(() => {
    if (!archeryVisible()) return;
    sound.thud();
    if (e.detail.hit) sound.cheer(false);
  }, 780);
});
window.addEventListener('naadam:archery-finish', () => {
  if (archeryVisible()) sound.cheer(true);
});

/* ---------------- Live page: simulated broadcast of the field ---------------- */
// Everything here is driven by the same simulated data as the sport pages — not a real broadcast.
const LIVE_TABS = [['wrestling', 'Бөх', 'Wrestling'], ['racing', 'Морь', 'Racing'], ['archery', 'Сур', 'Archery']];
const liveLog = [];
let liveTab = 'wrestling', liveFocus = null, liveField = null;
const liveStart = Date.now();

function watchLive(i) {
  liveFocus = i; liveTab = 'wrestling';
  if (location.hash === '#live') setLiveTab('wrestling'); else location.hash = 'live';
}
function buildLive() {
  const root = $('#live-root'); if (!root) return;
  root.innerHTML = `<div class="lv-live">
    <div class="lv-live-main">
      <div class="lv-live-tabs" role="tablist">${LIVE_TABS.map(([id, mn, en]) => `<button type="button" role="tab" data-tab="${id}">${sportIcon(id)} ${t(mn, en)}</button>`).join('')}</div>
      <div class="lv-screen">
        <div class="lv-screen-field" id="lv-live-field"></div>
        <div class="lv-screen-top">
          <span class="lv-live-badge"><i></i>LIVE</span><span class="lv-live-time" id="lv-live-time">00:00</span>
          <span class="lv-live-sim">${t('Демо', 'Demo')}</span>
        </div>
        <div class="lv-lower" id="lv-lower"></div>
      </div>
      <div class="lv-live-controls" id="lv-live-controls"></div>
    </div>
    <aside class="lv-live-side">
      <div class="lv-panel lv-score" id="lv-score"></div>
      <div class="lv-panel lv-log"><span class="lv-kicker">${t('Талбайн тэмдэглэл', 'Field notes')}</span><ol id="lv-log"></ol></div>
    </aside>
  </div>
  <div class="lv-live-bottom">
    <div class="lv-panel"><div class="lv-head" style="margin-bottom:16px"><div><span class="lv-kicker">${t('Үзэгчдийн сэтгэгдэл', 'From the spectators')}</span></div></div><div data-comments="live"></div></div>

  </div>`;
  $$('[data-tab]', root).forEach(b => b.addEventListener('click', () => setLiveTab(b.dataset.tab)));
  mountComments($('[data-comments="live"]', root), 'live');
  setLiveTab(liveTab);
  renderLog();
}
function setLiveTab(tab) {
  liveTab = tab; window.naadamLiveTab = tab;
  window.naadamApp?.archery?.sync(!$('#splash') && (window.naadamApp.page === 'archery' || window.naadamApp.page === 'live' && tab === 'archery'));
  $$('#live-root [data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
  const host = $('#lv-live-field'); if (!host) return;
  liveField?.destroy?.();
  if (tab === 'wrestling') liveField = new WrestlingTrackingField(host, 16, (slot, marker) => {
    const bout = wrestlingTracker.slotBouts[slot];
    if (bout) openProfile(bout.wrestlers[Number(marker.dataset.side)].id);
  });
  if (tab === 'racing') liveField = new RaceField(host, raceOptions);
  if (tab === 'archery') liveField = new ArcheryField(host);
  syncWrestling();
  refreshLive();
  renderLiveControls();
}
function refreshLive() {
  if (!liveField || !$('#lv-live-field')) return;
  if (liveTab === 'wrestling' && wrestlingTracker.packet) {
    liveField.setWrestlers(wrestlingTracker.slotBouts.map(bout => bout?.wrestlers.map(w => wrestlingTracker.describe(w.id)) ?? null));
    liveField.update(wrestlingTracker.slotBouts, true);
    liveField.setCrowdLevel(wrestlingTracker.packet.crowd.level);
    const chant = wrestlingTracker.packet.crowd.chant ?? '';
    if (liveField.currentChant !== chant) { liveField.currentChant = chant; liveField.setCrowdChant(chant); }
    liveField.svg.querySelectorAll('.wt-marker').forEach(marker => marker.classList.toggle('wt-followed', Number(marker.dataset.wrestlerId) === liveFocus));
  }
  if (liveTab === 'racing' && last('race')) liveField.update(last('race'));
  if (liveTab === 'archery') liveField.update(last('archery'));
  renderLiveScore();
}
const clickApp = id => document.getElementById(id)?.click();
function renderLiveControls() {
  const box = $('#lv-live-controls'); if (!box) return;
  if (liveTab === 'wrestling') {
    const done = wrestlingTracker.packet?.status === 'finished';
    box.innerHTML = `<a class="lv-btn red" href="#wrestling">${t('512 бөхийн тэмцээн', '512-wrestler tournament')} ↗</a>
      <span class="lv-hint">${t('Тэмцээний явц шууд шинэчлэгдэнэ', 'Updates continuously')}${done ? ' · ' + t('Тэмцээн дууслаа', 'Tournament finished') : ''}</span>`;
  } else if (liveTab === 'racing') {
    box.innerHTML = `<button type="button" class="lv-btn red" data-act="pause">${racePaused ? '▶ ' + t('Үргэлжлүүлэх', 'Resume') : 'Ⅱ ' + t('Зогсоох', 'Pause')}</button>
      <span class="lv-hint">${t('Багц дээр дарж дагаарай', 'Tap a pack to follow it')}</span>`;
  } else {
    const a = last('archery');
    box.innerHTML = `<button type="button" class="lv-btn red" data-act="archpause">${a?.paused ? '▶ '+t('Үргэлжлүүлэх','Resume') : 'Ⅱ '+t('Түр зогсоох','Pause view')}</button>
      <a class="lv-btn ghost" href="#archery">${t('Сурын талбай', 'Archery field')} ↗</a>
      <button type="button" class="lv-btn ghost" data-act="gender">${a?.gender === 'female' ? t('Эрэгтэй рүү','Men') : t('Эмэгтэй рүү','Women')}</button>`;

  }
  $$('[data-act]', box).forEach(b => b.addEventListener('click', () => liveAction(b.dataset.act)));
}
async function liveAction(act) {
  if (act === 'pause') { clickApp('race-pause'); renderLiveControls(); }
  if (act === 'archpause') clickApp('arch-pause');
  if (act === 'gender') document.querySelector(`.arch-gender button[data-gender="${last('archery')?.gender === 'female' ? 'male' : 'female'}"]`)?.click();
}
function renderLiveScore() {
  const box = $('#lv-score'), lower = $('#lv-lower'); if (!box) return;
  if (liveTab === 'wrestling') {
    const packet = wrestlingTracker.packet;
    if (!packet) { box.textContent = t('512 бөхийн тэмцээнд холбогдож байна…', 'Connecting to the tournament…'); lower.textContent = ''; return; }
    const focus = liveFocus !== null && getWrestler(liveFocus) ? `<p class="lv-focus">⭐ ${t('Таны дагаж буй', 'Following')}: <b>${esc(legendName(getWrestler(liveFocus)))}</b></p>` : '';
    box.innerHTML = `<span class="lv-kicker">${packet.round} / 9 ${t('ДАВАА', 'ROUNDS')} · 512 ${t('БӨХ', 'WRESTLERS')}</span>
      <div class="lv-kpis"><div><b>${packet.activeBouts}</b><small>${t('Барилдаж буй хос', 'Active bouts')}</small></div><div><b>${packet.remainingWrestlers}</b><small>${t('Үлдсэн бөх', 'Remaining')}</small></div><div><b>${packet.completedBouts}</b><small>${t('511-ээс дууссан', 'of 511 completed')}</small></div></div>${focus}`;
    if (packet.status === 'finished') {
      box.innerHTML += `<button type="button" class="lv-side" data-profile="${packet.champion}">${avatar(packet.champion)}<span><b>${esc(t(packet.championName, packet.championNameEn))}</b><small>🏆 ${t('Тэмцээний түрүү', 'Champion')}</small></span></button>`;
      lower.innerHTML = `<b>🏆 ${esc(t(packet.championName, packet.championNameEn))}</b><span>${t('9 даваад түрүүллээ', 'Winner of all nine rounds')}</span>`;
    } else {
      const result = packet.recentResults[0];
      lower.innerHTML = result ? `<b>✓ ${esc(t(result.winnerName, result.winnerNameEn))}</b><span>${t('давлаа', 'won')}</span><small>${packet.round}-р ${t('даваа', 'round')}</small>` : `<b>${packet.round}-р ${t('даваа', 'round')}</b><span>${packet.activeBouts} ${t('хос барилдаж байна', 'bouts in progress')}</span>`;
    }
  } else if (liveTab === 'racing') {
    const r = last('race'); if (!r) { box.innerHTML = ''; lower.innerHTML = ''; return; }
    const rows = r.pack == null ? r.sorted.slice(0, 10) : raceGroup(r.sorted, r.pack);
    box.innerHTML = `<span class="lv-kicker">${r.pack == null ? t('ЭХНИЙ 10 / 100 МОРЬ', 'TOP 10 / 100 HORSES') : t('ДАГАЖ БУЙ БАГЦ', 'FOLLOWING PACK')} · 18 ${t('км', 'km')}</span><ol class="lv-race-list">${rows.map(h => `<li class="${h.id === r.selected ? 'on' : ''}" data-racer="${h.id}"><span class="lv-rank">${h.rank}</span><i style="background:${h.color}"></i><span><b>${esc(h.name)}</b><small>${esc(h.rider)}</small></span><em>${Math.min(100, h.progress).toFixed(0)}%</em></li>`).join('')}</ol>`;
    $$('[data-racer]', box).forEach(li => li.addEventListener('click', () => pickRacer(+li.dataset.racer)));
    const lead = r.sorted.find(h => h.id === r.selected) ?? rows[0];
    if (!lead) { lower.textContent = ''; return; }
    lower.innerHTML = `<b>${lead.rank}. ${esc(lead.name)}</b><span>${esc(lead.rider)}</span><small>${Math.round(Math.min(100, lead.progress) * 180).toLocaleString('en-US')} / 18,000 ${t('м', 'm')}</small>`;
  } else {
    const a = last('archery'); if (!a) { box.innerHTML = ''; lower.innerHTML = ''; return; }
    const nm = person => esc(t(person.name, person.en)), lastShot = a.shots.at(-1);
    const current = a.current ?? a.winner ?? a.archers[0], shooter = a.archers.find(person => person.id === lastShot?.archer);
    box.innerHTML = `<span class="lv-kicker">${a.gender === 'male' ? t('ЭРЭГТЭЙ · 25','MEN · 25') : t('ЭМЭГТЭЙ · 25','WOMEN · 25')} · ${a.distance} ${t('м','m')} · ${a.round + 1}/4 ${t('ҮЕ','ROUNDS')}</span>
      <ol class="lv-race-list lv-arch-list">${a.ranking.slice(0, 10).map((person, i) => `<li class="${a.current?.id === person.id ? 'on' : ''}"><span class="lv-rank">${i + 1}</span><i style="background:${a.current?.id === person.id ? '#e0524a' : '#d6bb7d'}"></i><span><b>${nm(person)}</b><small>${esc(t(person.aimag, person.aimagEn))} · #${person.bib}</small></span><em>${person.hits}<small>/${person.arrows}</small></em></li>`).join('')}</ol>
      <p class="lv-prob-note">${a.completedShots} / 400 ${t('сум · автомат demo','arrows · automatic demo')}</p>`;
    lower.innerHTML = a.done ? `<b>🏆 ${nm(a.winner)}</b><span>${a.winner.hits} / 16 ${t('онолт','hits')}</span>`
      : lastShot ? `<b>${nm(shooter)}</b><span>${lastShot.hit ? t('ОНОЛОО — УУХАЙ!','HIT — UUKHAI!') : t('АЛДЛАА','MISSED')}</span>`
      : `<b>${nm(current)}</b><span>${t('Сумаа бэлдэж байна…','Getting ready…')}</span>`;

  }
  $$('[data-profile]', box).forEach(x => x.addEventListener('click', () => openProfile(+x.dataset.profile)));
}
function logEvent(icon, mn, en) {
  liveLog.unshift({at: new Date(), icon, mn, en});
  liveLog.length = Math.min(liveLog.length, 30);
  renderLog();
}
let loggedTournament = null, loggedRound = 0, loggedChampion = false;
const loggedResults = new Set();
function recordWrestlingEvents(packet) {
  if (loggedTournament !== packet.runId) {
    loggedTournament = packet.runId; loggedRound = 0; loggedChampion = false;
    loggedResults.clear();
  }
  if (loggedRound !== packet.round) {
    loggedRound = packet.round;
    logEvent('🤼', `${packet.round}-р даваа · ${packet.roundTotal * 2} бөх`, `Round ${packet.round} · ${packet.roundTotal * 2} wrestlers`);
  }
  const results = [...packet.recentResults, ...(packet.events ?? [])].sort((a, b) => a.endedAt - b.endedAt || a.id.localeCompare(b.id));
  for (const result of results) {
    if (loggedResults.has(result.id)) continue;
    loggedResults.add(result.id);
    liveLog.unshift({at: new Date(result.occurredAt), icon: '✓',
      mn: `${result.round}-р даваа: ${result.winnerName} давлаа, ${result.loserName} унав`,
      en: `Round ${result.round}: ${result.winnerNameEn} beat ${result.loserNameEn}`});
  }
  liveLog.length = Math.min(liveLog.length, 30);
  if (packet.status === 'finished' && !loggedChampion) {
    loggedChampion = true;
    logEvent('🏆', `${packet.championName} 9 даваад түрүүллээ`, `${packet.championNameEn} won all nine rounds`);
  } else renderLog();
}
function renderLog() {
  const ol = $('#lv-log'); if (!ol) return;
  ol.innerHTML = liveLog.length ? liveLog.map(e => `<li><time>${e.at.toLocaleTimeString('en-GB', {hour12: false})}</time><span>${e.icon} ${esc(t(e.mn, e.en))}</span></li>`).join('')
    : `<li class="lv-empty">${t('Барилдаан, уралдаан эхлэхийг хүлээж байна…', 'Waiting for the action…')}</li>`;
}
window.addEventListener('naadam:race-finish', e => { const f = e.detail.podium[0]; if (f) logEvent('🏁', `${f.name} (${f.rider}) барианд түрүүлж ирлээ`, `${f.name} (${f.rider}) won the race`); });
window.addEventListener('naadam:shot', e => { const d = e.detail; logEvent(d.hit ? '🎯' : '🏹', `${d.name}: ${d.hit ? 'онолоо, уухай!' : 'алдлаа'} (${d.hits} онолт)`, `${d.en}: ${d.hit ? 'hit, uukhai!' : 'missed'} (${d.hits} hits)`); });
window.addEventListener('naadam:archery-finish', e => { const w = e.detail.winner; logEvent('🏆', `Сур харваа: ${w.name} ${w.hits} онолтоор түрүүллээ`, `Archery: ${w.en} won with ${w.hits} hits`); });
for (const name of ['race', 'archery']) window.addEventListener('naadam:' + name, () => { if (window.naadamApp?.page === 'live') { refreshLive(); if (name !== 'race') renderLiveControls(); } });
window.addEventListener('naadam:page', e => { if (e.detail.page === 'live') setLiveTab(liveTab); });
setInterval(() => {
  const s = liveTab === 'wrestling' && wrestlingTracker.packet ? wrestlingTracker.packet.second
    : liveTab === 'archery' && last('archery') ? last('archery').second : Math.floor((Date.now() - liveStart) / 1000);
  const tm = $('#lv-live-time');
  if (tm) tm.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

}, 1000);

/* ---------------- Boot + language/theme refresh ---------------- */
const wrestlingTracker = new WrestlingTracker($('#wrestling-tracker'), {
  prepare: prefetchWrestlers,
  onFrame: packet => {
    (window.naadamLast ||= {}).wrestling = packet;
    recordWrestlingEvents(packet);
    if (liveTab === 'wrestling') { refreshLive(); renderLiveControls(); }
  },
  describe: i => {
    const wrestler = getWrestler(i);
    if (!wrestler) return {id: i, name: '…', shortName: '…', title: '', rank: WRESTLING_RANKS.falcon, hasProfile: false};
    const rank = WRESTLING_RANKS[wrestler.rank];
    const name = legendName(wrestler);
    const title = wrestler.title[lang()];
    return {id: i, name, shortName: name.slice(name.indexOf(' ') + 1), title, rank, hasProfile: true,
      home: wrestler.home?.[lang()], born: wrestler.born, wins: wrestler.wins};
  },
  ranks: () => Object.values(WRESTLING_RANKS).map(rank => ({...rank, label: rank[lang()]})),
  onPick: openProfile,
  onCheer: level => {
    if (!sound.on || document.hidden) return;
    sound.cheer(level === 5);
    for (let i = 0; i < level; i++) {
      sound.noise(.09, {freq: 1800 + i * 120, gain: .065, when: .18 + i * .11});
    }
  },
});
const syncWrestling = () => {
  wrestlingTracker.sync(!$('#splash') && (window.naadamApp?.page === 'wrestling' || (window.naadamApp?.page === 'live' && liveTab === 'wrestling')));
};
window.addEventListener('naadam:page', syncWrestling);
window.addEventListener('naadam:entered', syncWrestling, {once: true});
syncWrestling();

function buildAll() {
  setFieldLabels({tribune: t('ШҮҮГЧИЙН ТАВЦАН', 'JUDGES'), start: t('ГАРАА', 'START'), finish: t('БАРИА', 'FINISH'), km: t('км', 'km'), uukhai: t('Уухай!', 'Uukhai!'), wind: t('САЛХИ', 'WIND'), m: t('м', 'm'), ms: t('м/с', 'm/s'), men: t('ЭРЭГТЭЙ', 'MEN'), women: t('ЭМЭГТЭЙ', 'WOMEN'), round: t('ҮЕ', 'ROUND'), finished: t('ДУУСЛАА', 'FINISHED'), lang: t('mn', 'en')});
  buildHero();
  buildHomeSections();
  buildSportPages();
  wrestlingTracker.updateNames();
  wrestlingTracker.updateRankLegend();
  buildLive();
}
buildAll();
loadComments();
let lastLang = lang();
new MutationObserver(() => {
  if (lang() === lastLang) return;
  lastLang = lang();
  commentBoxes.clear();
  buildAll();
  commentBoxes.forEach(renderCommentBox);
}).observe(document.documentElement, {attributes: true, attributeFilter: ['data-lang']});
