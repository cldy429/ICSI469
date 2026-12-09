const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
const mix = (a, b, t) => a + (b - a) * t;
const language = () => document.documentElement.dataset.lang === 'en' ? 'en' : 'mn';
const text = (mn, en) => language() === 'en' ? en : mn;
const PHASES = {
  approach: ['Ойртож байна', 'Approaching'],
  grapple: ['Барьц авсан', 'Grappling'],
  separate: ['Барьц салсан', 'Separated'],
  finished: ['Барилдаан дууслаа', 'Bout finished'],
};

function athlete(side) {
  const jersey = side ? '#b35346' : '#397a96';
  const skin = side ? '#d9a77e' : '#ebc09b';
  return `<g class="wt-duel-actor" data-actor="${side}" style="--duel-jersey:${jersey};--duel-skin:${skin}">
    <ellipse class="wt-duel-shadow" cy="54" rx="29" ry="5"/>
    <g class="wt-duel-pose">
      <path d="M-9 10-17 31-23 45M9 10 18 30 24 45" fill="none" stroke="${skin}" stroke-width="11" stroke-linecap="round"/>
      <path d="M-28 34h12l-1 16q-8 8-23 4l2-5 12-2ZM18 34h12l-1 13 11 2 2 5q-15 4-24-4Z" fill="#333c3a" stroke="#c9ad77" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M-18-4Q0 1 18-4L16 13 4 17 0 8-4 17-16 13Z" fill="${jersey}" stroke="#f0d39b" stroke-width="1.4"/>
      <g class="wt-duel-upper">
        <path d="M-10-46Q-27-44-24-25L-17-3Q0 3 17-3L24-25Q27-44 10-46Z" fill="${skin}" stroke="#aa7958" stroke-width="1"/>
        <path d="M-10-46-2-38-9-22-24-26Q-28-41-10-46ZM10-46 2-38 9-22 24-26Q28-41 10-46Z" fill="${jersey}" stroke="#e7cf9d" stroke-width="1.3"/>
        <path d="M-3-22q3 4 6 0M0-18v11" fill="none" stroke="#bb8765" stroke-width="1"/>
        <path class="wt-duel-arm-back" fill="none" stroke="#c38f69" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>
        <circle class="wt-duel-hand-back" r="5.6" fill="${skin}" stroke="#af7d59" stroke-width=".8"/>
        <path class="wt-duel-arm-front" fill="none" stroke="${skin}" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M10-42 18-36M-13-42-7-34" stroke="${jersey}" stroke-width="13" stroke-linecap="round"/>
        <circle class="wt-duel-hand-front" r="6" fill="${skin}" stroke="#af7d59" stroke-width=".8"/>
        <path d="M-5-58v12h11v-12" fill="${skin}"/>
        <circle cy="-69" r="12" fill="${skin}" stroke="#af7d59" stroke-width=".8"/>
        <path d="M-11-70q-3-17 13-13 11 0 10 10l-7-4-8 1-4 8Z" fill="#34312e"/>
        <circle cx="-9" cy="-67" r="3" fill="${skin}"/>
        <path d="M8-71h.1m2 8-4 1" stroke="#503e31" stroke-width="1.8" stroke-linecap="round"/>
      </g>
    </g>
  </g>`;
}

// The pose is an illustration of the current server phase, not a second bout
// simulator. Distance within each phase follows the live field coordinates.
export function duelLayout(bout) {
  const [a, b] = bout.wrestlers;
  const distance = Math.hypot((a.x - b.x) * 5.4, (a.y - b.y) * 2.7);
  const gripping = bout.phase === 'grapple';
  const gap = gripping ? clamp(45 + distance * .45, 58, 74)
    : bout.phase === 'finished' ? 112
    : clamp((bout.phase === 'approach' ? 50 : 72) + distance * 2.8, 105, 220);
  return {gap, center: 220 + clamp(((a.x + b.x) / 2 - 50) * .3, -15, 15),
    grip: Number(gripping), ready: Number(bout.phase === 'approach'), lean: gripping ? 9 : 0,
    fall0: Number(a.state === 'fallen'), fall1: Number(b.state === 'fallen'),
    win0: Number(a.state === 'winner'), win1: Number(b.state === 'winner')};
}

export class WrestlingBoutPreview {
  static active = null;

  constructor(field, onProfile, id) {
    this.field = field; this.onProfile = onProfile; this.id = id;
    this.events = new AbortController(); const signal = this.events.signal;
    document.addEventListener('keydown', event => {
      if (this.slot === null || this.slot === undefined || event.key !== 'Escape') return;
      event.preventDefault(); event.stopImmediatePropagation(); this.close(true);
    }, {capture: true, signal});
    document.addEventListener('pointerdown', event => {
      if (this.slot === null || this.slot === undefined || this.element?.contains(event.target) || this.field.svg.contains(event.target)) return;
      this.close();
    }, {signal});
    window.addEventListener('naadam:page', () => this.close(), {signal});
    window.addEventListener('hashchange', () => this.close(), {signal});
    window.addEventListener('resize', () => this.position(), {signal});
    window.addEventListener('scroll', () => this.position(), {passive: true, signal});
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.close(); }, {signal});
  }

  build() {
    if (this.element) return;
    const element = this.element = document.createElement('section');
    element.id = this.id; element.className = 'wt-duel'; element.hidden = true;
    element.setAttribute('role', 'region'); element.setAttribute('aria-label', text('Барилдааны ойрын харагдац', 'Live bout close-up'));
    const card = side => `<article class="wt-duel-profile" data-profile-side="${side}">
      <div class="wt-duel-profile-top"><span class="wt-duel-rank-mark" aria-hidden="true"></span><small class="wt-duel-side"></small></div>
      <h3></h3><p class="wt-duel-title"></p><p class="wt-duel-home"></p>
      <dl><div><dt data-label="born"></dt><dd data-fact="born"></dd></div><div><dt data-label="wins"></dt><dd data-fact="wins"></dd></div></dl>
      <span class="wt-duel-state"></span><button type="button" class="wt-duel-profile-button" data-side="${side}"></button>
    </article>`;
    element.innerHTML = `<header class="wt-duel-header"><div><span class="wt-duel-live">● ${text('ШУУД', 'LIVE')}</span><b class="wt-duel-heading"></b></div>
      <div class="wt-duel-actions"><button type="button" class="wt-duel-pin" aria-pressed="false"></button><button type="button" class="wt-duel-close" aria-label="${text('Ойрын харагдац хаах', 'Close bout preview')}">×</button></div></header>
      <div class="wt-duel-content">${card(0)}<div class="wt-duel-center"><p class="wt-duel-phase" role="status"></p>
        <svg class="wt-duel-scene" viewBox="0 0 440 225" aria-label="${text('Хоёр бөхийн live барилдааны дүрслэл', 'Live illustration of the wrestling pair')}">
          <ellipse cx="220" cy="190" rx="204" ry="29" fill="#dce2c7"/><ellipse cx="220" cy="190" rx="160" ry="22" fill="none" stroke="#a2b398" stroke-width="1" stroke-dasharray="4 6"/>
          <path d="m202 190 18-10 18 10-18 10Z" fill="none" stroke="#b2b895" stroke-width="1.2"/>
          ${athlete(0)}${athlete(1)}
        </svg><div class="wt-duel-spacing"><span class="wt-duel-proximity"></span><small class="wt-duel-update"></small></div>
      </div>${card(1)}</div>`;
    document.body.append(element);
    this.cards = [...element.querySelectorAll('.wt-duel-profile')];
    this.actors = [...element.querySelectorAll('[data-actor]')].map(root => ({
      root, pose: root.querySelector('.wt-duel-pose'), upper: root.querySelector('.wt-duel-upper'),
      back: root.querySelector('.wt-duel-arm-back'), front: root.querySelector('.wt-duel-arm-front'),
      backHand: root.querySelector('.wt-duel-hand-back'), frontHand: root.querySelector('.wt-duel-hand-front'),
    }));
    element.querySelector('.wt-duel-close').onclick = () => this.close(true);
    element.querySelector('.wt-duel-pin').onclick = () => { this.pinned = !this.pinned; this.renderPin(); };
    element.querySelectorAll('.wt-duel-profile-button').forEach(button => button.onclick = () => {
      const slot = this.slot, side = Number(button.dataset.side);
      if (!this.currentBout()) return;
      this.close(); this.onProfile(slot, side);
    });
    element.addEventListener('pointerenter', () => clearTimeout(this.hideTimer));
    element.addEventListener('pointerleave', () => this.scheduleClose());
    element.addEventListener('focusin', () => clearTimeout(this.hideTimer));
    element.addEventListener('focusout', event => { if (!element.contains(event.relatedTarget)) this.scheduleClose(); });
  }

  currentBout() {
    const bout = this.field.currentBouts?.[this.slot];
    return bout && this.identity === this.key(bout) ? bout : null;
  }
  key(bout) { return bout.id + ':' + bout.wrestlers.map(w => w.id).join(','); }

  hover(slot, trigger) {
    clearTimeout(this.hideTimer); clearTimeout(this.showTimer);
    if (this.pinned || this.slot === slot) return;
    const bout = this.field.currentBouts?.[slot]; if (!bout) return;
    const identity = this.key(bout);
    this.showTimer = setTimeout(() => {
      if (this.field.currentBouts?.[slot] && this.key(this.field.currentBouts[slot]) === identity) this.open(slot, {trigger});
    }, 100);
  }

  open(slot, {pin = false, trigger} = {}) {
    if (this.restoringFocus) return;
    const bout = this.field.currentBouts?.[slot], view = this.field.bouts[slot];
    if (!bout || !view?.profiles) return;
    clearTimeout(this.showTimer); clearTimeout(this.hideTimer);
    if (WrestlingBoutPreview.active && WrestlingBoutPreview.active !== this) WrestlingBoutPreview.active.close();
    WrestlingBoutPreview.active = this;
    this.build();
    const changed = this.identity !== this.key(bout) || this.element.hidden;
    this.slot = slot; this.identity = this.key(bout); this.trigger = trigger ?? view.dots[0];
    this.pinned = pin; this.element.hidden = false;
    this.field.highlightBout(slot);
    this.field.bouts.forEach((v, i) => v.dots.forEach(dot => {
      if (i === slot) { dot.setAttribute('aria-expanded', 'true'); dot.setAttribute('aria-controls', this.id); }
      else if (dot.getAttribute('aria-controls') === this.id) {
        dot.setAttribute('aria-expanded', String(v.root.classList.contains('wt-selected')));
        dot.setAttribute('aria-controls', 'wt-pair-panel');
      }
    }));
    this.renderPin(); this.update(!changed); this.position();
  }

  renderPin() {
    if (!this.element) return;
    const button = this.element.querySelector('.wt-duel-pin');
    button.setAttribute('aria-pressed', String(Boolean(this.pinned)));
    button.textContent = this.pinned ? text('Тогтоосон', 'Pinned') : text('Тогтоох', 'Pin');
  }

  position() {
    if (!this.element || this.element.hidden) return;
    const rect = this.field.svg.getBoundingClientRect();
    if (!rect.width || !rect.height || rect.bottom < 80 || rect.top > innerHeight || !this.field.svg.isConnected) { this.close(); return; }
    const width = Math.min(880, innerWidth - 24);
    this.element.style.width = width + 'px';
    this.element.style.left = clamp(rect.left + rect.width / 2, width / 2 + 12, innerWidth - width / 2 - 12) + 'px';
    const height = Math.min(this.element.scrollHeight, innerHeight - 110);
    const bottom = innerWidth <= 720 ? 12 : clamp(innerHeight - rect.bottom + 12, 12, Math.max(12, innerHeight - 92 - height));
    this.element.style.bottom = bottom + 'px';
  }

  scheduleClose() {
    clearTimeout(this.showTimer); clearTimeout(this.hideTimer);
    if (this.pinned || this.element?.contains(document.activeElement)) return;
    this.hideTimer = setTimeout(() => this.close(), 260);
  }

  close(restoreFocus = false) {
    clearTimeout(this.showTimer); clearTimeout(this.hideTimer); cancelAnimationFrame(this.animation);
    if (this.slot === null || this.slot === undefined) return;
    const old = this.field.bouts[this.slot];
    old?.dots.forEach(dot => {
      dot.setAttribute('aria-expanded', String(old.root.classList.contains('wt-selected')));
      dot.setAttribute('aria-controls', 'wt-pair-panel');
    });
    this.slot = null; this.pinned = false; this.identity = null;
    if (this.element) this.element.hidden = true;
    this.field.highlightBout(null);
    if (WrestlingBoutPreview.active === this) WrestlingBoutPreview.active = null;
    if (restoreFocus && this.trigger?.isConnected) {
      this.restoringFocus = true; this.trigger.focus({preventScroll: true}); this.restoringFocus = false;
    }
    this.pose = null;
  }

  update(animate = true) {
    if (this.slot === null || this.slot === undefined) return;
    const bout = this.currentBout();
    if (!bout || !this.field.svg.isConnected) { this.close(); return; }
    const view = this.field.bouts[this.slot];
    this.renderPin();
    this.element.querySelector('.wt-duel-live').textContent = '● ' + text('ШУУД', 'LIVE');
    this.element.querySelector('.wt-duel-close').setAttribute('aria-label', text('Ойрын харагдац хаах', 'Close bout preview'));
    this.element.dataset.boutId = bout.id; this.element.dataset.phase = bout.phase;
    this.element.querySelector('.wt-duel-heading').textContent = text(`${bout.round}-р даваа · Хос ${this.slot + 1}`, `Round ${bout.round} · Pair ${this.slot + 1}`);
    const phaseText = bout.phase === 'finished'
      ? view.profiles[bout.wrestlers.findIndex(w => w.id === bout.winner)].shortName + text(' давлаа', ' won')
      : text(...PHASES[bout.phase]);
    const phaseNode = this.element.querySelector('.wt-duel-phase');
    if (phaseNode.textContent !== phaseText) phaseNode.textContent = phaseText;
    const rawDistance = Math.hypot(bout.wrestlers[0].x - bout.wrestlers[1].x, bout.wrestlers[0].y - bout.wrestlers[1].y);
    this.element.querySelector('.wt-duel-proximity').textContent = bout.phase === 'grapple' ? text('Барьцтай', 'In contact')
      : bout.phase === 'finished' ? text('Даваа шийдэгдлээ', 'Result confirmed')
      : rawDistance > 9 ? text('Хол зайтай', 'Apart') : text('Ойр зайд', 'Close range');
    this.element.querySelector('.wt-duel-update').textContent = text('Талбайн live төлөв', 'Live field state');
    this.cards.forEach((card, side) => {
      const info = view.profiles[side], wrestler = bout.wrestlers[side];
      card.style.setProperty('--duel-rank', info.rank.color);
      card.querySelector('.wt-duel-rank-mark').textContent = info.rank.symbol;
      card.querySelector('.wt-duel-side').textContent = side ? text('УЛААН ТАЛ', 'RED SIDE') : text('ХӨХ ТАЛ', 'BLUE SIDE');
      card.querySelector('h3').textContent = info.name;
      card.querySelector('.wt-duel-title').textContent = info.title;
      card.querySelector('.wt-duel-home').textContent = info.home || text('Нутаг бүртгэгдээгүй', 'Hometown unavailable');
      card.querySelector('[data-label="born"]').textContent = text('Төрсөн он', 'Born');
      card.querySelector('[data-fact="born"]').textContent = info.born ?? '—';
      card.querySelector('[data-label="wins"]').textContent = text('Улсын түрүү', 'State titles');
      card.querySelector('[data-fact="wins"]').textContent = info.wins ?? '—';
      card.querySelector('.wt-duel-state').textContent = wrestler.state === 'winner' ? text('Давсан', 'Winner') : wrestler.state === 'fallen' ? text('Унасан', 'Fallen') : text('Барилдаж байна', 'Wrestling');
      card.dataset.state = wrestler.state;
      const button = card.querySelector('button'); button.textContent = text('Дэлгэрэнгүй ↗', 'Full profile ↗'); button.disabled = !info.hasProfile;
    });
    const target = duelLayout(bout), from = this.pose;
    cancelAnimationFrame(this.animation);
    if (!animate || !from || matchMedia('(prefers-reduced-motion: reduce)').matches) { this.draw(target); return; }
    const started = performance.now();
    const step = now => {
      const t = Math.min(1, (now - started) / 1000);
      this.draw(Object.fromEntries(Object.keys(target).map(key => [key, mix(from[key], target[key], t)])));
      if (t < 1) this.animation = requestAnimationFrame(step);
    };
    this.animation = requestAnimationFrame(step);
  }

  draw(pose) {
    this.pose = pose;
    this.actors.forEach((actor, side) => {
      const x = pose.center + (side ? 1 : -1) * pose.gap / 2;
      const fall = pose['fall' + side], win = pose['win' + side];
      actor.root.setAttribute('transform', `translate(${x} 150) scale(${side ? -1 : 1} 1)`);
      actor.root.style.opacity = String(1 - fall * .35);
      actor.pose.setAttribute('transform', `rotate(${-82 * fall} 0 45)`);
      actor.upper.setAttribute('transform', `rotate(${pose.lean * (1 - fall)} 0 -3)`);
      const reach = clamp(pose.gap - 28, 28, 52);
      const backX = mix(mix(12, 23, pose.ready), reach - 8, pose.grip);
      const backY = mix(mix(-18, -40, pose.ready), -46, pose.grip);
      const frontX = mix(mix(16, 27, pose.ready), reach, pose.grip);
      const frontY = mix(mix(-10, -28, pose.ready), -21, pose.grip);
      const bx = mix(backX, -25, win), by = mix(backY, -88, win);
      const fx = mix(frontX, 32, win), fy = mix(frontY, -91, win);
      actor.back.setAttribute('d', `M-13-42Q${mix(-3, -31, win)} ${mix(-23, -64, win)} ${bx} ${by}`);
      actor.front.setAttribute('d', `M10-42Q${mix(26, 35, win)} ${mix(-29, -68, win)} ${fx} ${fy}`);
      actor.backHand.setAttribute('cx', bx); actor.backHand.setAttribute('cy', by);
      actor.frontHand.setAttribute('cx', fx); actor.frontHand.setAttribute('cy', fy);
    });
  }

  destroy() { this.close(); this.events.abort(); this.element?.remove(); }
}
