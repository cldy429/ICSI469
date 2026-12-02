const text = (mn, en) => document.documentElement.dataset.lang === 'en' ? en : mn;
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));

export function validArcheryPacket(packet) {
  if (packet?.type !== 'archery' || packet.schemaVersion !== 1 || typeof packet.runId !== 'string'
    || !['male', 'female'].includes(packet.gender) || ![1, 5, 10].includes(packet.speed)
    || !Number.isInteger(packet.completedShots) || packet.completedShots < 0 || packet.completedShots > 400
    || packet.totalShots !== 400 || packet.registryTotal !== 50 || packet.totalArchers !== 25
    || !Number.isInteger(packet.round) || packet.round < 0 || packet.round > 3
    || !Array.isArray(packet.archers) || packet.archers.length !== 25
    || new Set(packet.archers.map(a => a.id)).size !== 25
    || !packet.archers.every(a => Number.isInteger(a.id) && a.id >= 0 && a.id < 50 && a.gender === packet.gender
      && typeof a.name === 'string' && Number.isInteger(a.hits) && Number.isInteger(a.arrows)
      && a.hits >= 0 && a.hits <= a.arrows && a.arrows <= 16 && Array.isArray(a.roundScores) && a.roundScores.length === 4
      && a.roundScores.every(n => Number.isInteger(n) && n >= 0 && n <= 4) && a.roundScores.reduce((sum, n) => sum + n, 0) === a.hits)
    || packet.archers.reduce((sum, a) => sum + a.arrows, 0) !== packet.completedShots
    || !Array.isArray(packet.ranking) || packet.ranking.length !== 25
    || new Set(packet.ranking.map(a => a.id)).size !== 25
    || !packet.ranking.every(a => packet.archers.some(p => p.id === a.id && p.hits === a.hits && p.arrows === a.arrows))
    || !Array.isArray(packet.shots) || packet.shots.length > 20
    || !Array.isArray(packet.volley) || packet.volley.length > 4
    || !Array.isArray(packet.currentArrows) || packet.currentArrows.length > 4
    || !Number.isFinite(packet.wind) || packet.distance !== (packet.gender === 'male' ? 75 : 65)) return false;
  const validShot = shot => Number.isInteger(shot.seq) && shot.seq > 0 && shot.seq <= packet.completedShots
    && packet.archers.some(a => a.id === shot.archer) && [shot.x, shot.y].every(Number.isFinite)
    && (shot.hit ? Number.isInteger(shot.sur) && shot.sur >= 0 && shot.sur < 30 : shot.sur === null);
  return packet.shots.every(validShot) && packet.volley.every(validShot) && packet.currentArrows.every(validShot)
    && (!packet.current || packet.archers.some(a => a.id === packet.current.id))
    && (!packet.done || packet.completedShots === 400 && packet.archers.some(a => a.id === packet.winner?.id));
}

export function filterArchers(archers, query) {
  const term = query.trim().toLocaleLowerCase();
  return term ? archers.filter(a => [a.name, a.en, a.aimag, a.rank, a.club, String(a.bib), '#' + a.bib]
    .some(value => value?.toLocaleLowerCase().includes(term))) : archers;
}

export class ArcheryDemo {
  constructor(root, emit) {
    this.root = root; this.emit = emit; this.gender = 'male'; this.rows = new Map();
    this.speed = Number(new URLSearchParams(location.search).get('archerySpeed'));
    if (![1, 5, 10].includes(this.speed)) this.speed = 5;
    this.cameraMode = matchMedia('(max-width: 530px)').matches ? 'target' : 'field';
    this.followCurrent = true; this.paused = false;
    this.find = selector => root.querySelector(selector);
    this.find('#arch-speed').value = this.speed;
    this.find('#arch-pause').onclick = () => this.togglePause();
    this.find('#reset-shots').onclick = () => this.reset();
    this.find('#arch-search').oninput = () => this.render();
    this.find('#arch-follow-current').onclick = () => { this.followCurrent = true; this.render(); };
    this.find('#arch-speed').onchange = () => {
      this.speed = Number(this.find('#arch-speed').value);
      const url = new URL(location.href); url.searchParams.set('archerySpeed', this.speed); history.replaceState(null, '', url);
      if (this.active) this.connect();
    };
    root.querySelectorAll('[data-gender]').forEach(button => { button.onclick = () => {
      this.gender = button.dataset.gender; this.followCurrent = true; this.rows.clear(); this.paused = false;
      if (this.active) this.connect();
    }; });
    root.querySelectorAll('[data-archery-view]').forEach(button => { button.onclick = () => { this.cameraMode = button.dataset.archeryView; this.render(); }; });
    new MutationObserver(() => this.render()).observe(document.documentElement, {attributes: true, attributeFilter: ['data-lang']});
    this.render();
  }
  sync(active) {
    if (active === this.active) return;
    this.active = active;
    if (active) this.connect(); else { this.stream?.close(); this.stream = null; }
  }
  connect() {
    this.stream?.close(); this.state = null; this.pending = null; this.paused = false;
    this.find('#arch-champion').hidden = true;
    this.root.dataset.ready = 'false'; this.find('#arch-connection').textContent = text('Холбогдож байна…', 'Connecting…');
    const stream = this.stream = new EventSource(`/api/archery/events?gender=${this.gender}&speed=${this.speed}`);
    stream.onmessage = event => {
      if (stream !== this.stream) return;
      let packet; try { packet = JSON.parse(event.data); } catch { return; }
      if (!validArcheryPacket(packet) || packet.gender !== this.gender || packet.speed !== this.speed) return;
      this.pending = packet;
      this.find('#arch-connection').textContent = text('Шууд demo · 1 сек', 'Live demo · 1s');
      if (!this.paused) this.apply(packet);
    };
    stream.onerror = () => { if (this.stream === stream) this.find('#arch-connection').textContent = text('Дахин холбогдож байна…', 'Reconnecting…'); };
    this.render();
  }
  apply(packet) {
    const previous = this.state;
    if (previous?.runId !== packet.runId) this.followCurrent = true;
    this.state = packet; this.root.dataset.ready = 'true'; this.root.dataset.status = packet.status;
    this.render();
    const shot = packet.shots.at(-1);
    if (previous?.runId === packet.runId && shot && shot.seq > previous.completedShots) {
      const shooter = packet.archers.find(a => a.id === shot.archer);
      this.emit('shot', {...shot, count: shot.seq, name: shooter.name, en: shooter.en, hits: shooter.hits});
    }
    if (packet.done && (!previous?.done || previous.runId !== packet.runId)) this.emit('archery-finish', {winner: packet.winner, ranking: packet.ranking, gender: packet.gender});
  }
  togglePause() {
    this.paused = !this.paused;
    if (!this.paused && this.pending) this.apply(this.pending); else this.render();
  }
  async reset() {
    const button = this.find('#reset-shots'); button.disabled = true;
    try {
      const response = await fetch(`/api/archery/reset?gender=${this.gender}&speed=${this.speed}`, {method: 'POST'});
      if (!response.ok) throw new Error('Could not reset');
      this.connect();
    } catch { this.find('#arch-connection').textContent = text('Demo-г дахин эхлүүлж чадсангүй.', 'Could not restart the demo.'); }
    finally { button.disabled = false; }
  }
  render() {
    const find = this.find, packet = this.state;
    this.root.querySelectorAll('[data-gender]').forEach(button => { const on = button.dataset.gender === this.gender; button.classList.toggle('active', on); button.setAttribute('aria-pressed', String(on)); });
    this.root.querySelectorAll('[data-archery-view]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.archeryView === this.cameraMode)));
    find('#arch-pause').textContent = this.paused ? text('▶ Үргэлжлүүлэх', '▶ Resume') : text('Ⅱ Түр зогсоох', 'Ⅱ Pause view');
    find('#arch-pause').setAttribute('aria-pressed', String(this.paused));
    find('#reset-shots').hidden = !packet?.done;
    find('#arch-selected').hidden = !packet;
    const board = find('#arch-board');
    if (!packet) { board.textContent = text('Харваачдын мэдээллийг бэлдэж байна…', 'Preparing the archers…'); return; }
    const last = packet.shots.at(-1), lastShooter = packet.archers.find(a => a.id === last?.archer);
    const current = packet.current ?? packet.winner ?? lastShooter ?? packet.archers[0];
    find('#arch-round').textContent = `${packet.round + 1} / 4`;
    find('#arch-current').textContent = text(current.name, current.en);
    find('#arch-current-label').textContent = packet.done ? text('ТҮРҮҮ БОЛСОН ХАРВААЧ', 'DEMO CHAMPION')
      : packet.status === 'round-break' ? text('СҮҮЛД ХАРВАСАН', 'LAST ARCHER') : text('ОДОО ХАРВАХ ХАРВААЧ', 'CURRENT ARCHER');
    find('#arch-wind').textContent = `${packet.wind < 0 ? '←' : packet.wind > 0 ? '→' : '·'} ${Math.abs(packet.wind).toFixed(1)} ${text('м/с', 'm/s')}`;
    find('#arch-distance').textContent = packet.distance + ' ' + text('метр', 'metres');
    find('#arch-completed').textContent = `${packet.completedShots} / 400`;
    find('#arch-total-hits').textContent = packet.archers.reduce((sum, a) => sum + a.hits, 0);
    find('#arch-progress').value = packet.completedShots;
    find('#arch-phase').textContent = this.paused ? text('Дүрслэл түр зогссон', 'View paused') : packet.done ? text('Харваа дууслаа · түрүү тодорлоо', 'Complete · champion decided')
      : packet.status === 'round-break' ? packet.nextRoundAt === null ? text('Сүүлийн үе дууслаа · үр дүнг нэгтгэж байна', 'Final round complete · confirming the result')
        : text('Үе дууслаа · дараагийн үе бэлдэж байна', 'Round complete · preparing the next round') : text('Харваачид ээлжээрээ автоматаар харвана', 'Archers take their turns automatically');
    find('#last-shot').textContent = packet.done ? '🏆 ' + text(packet.winner.name, packet.winner.en) : last ? text(last.hit ? 'ОНОЛОО — УУХАЙ!' : 'АЛДЛАА', last.hit ? 'HIT — UUKHAI!' : 'MISSED') : text('СУМАА БЭЛДЭЖ БАЙНА', 'GETTING READY');
    find('#last-shot').dataset.result = last?.hit ? 'hit' : 'miss';
    find('#arch-last-name').textContent = packet.done ? `${packet.winner.hits} / 16 ` + text('онолт', 'hits')
      : lastShooter ? '#' + lastShooter.bib + ' · ' + text(lastShooter.name, lastShooter.en) : '';
    find('#arch-arrows').replaceChildren(...Array.from({length: 4}, (_, i) => {
      const node = document.createElement('span'), shot = packet.currentArrows[i];
      node.className = shot ? shot.hit ? 'hit' : 'miss' : '';
      node.textContent = shot ? shot.hit ? '●' : '×' : String(i + 1); return node;
    }));
    const filtered = filterArchers(packet.ranking, find('#arch-search').value);
    find('#archer-count').textContent = filtered.length + ' / 25';
    const focused = document.activeElement?.closest('.arch-row'), visible = new Set(filtered.map(a => a.id));
    for (const node of [...board.children]) if (!visible.has(Number(node.dataset.archer))) node.remove();
    for (const node of [...board.childNodes]) if (node.nodeType === 3) node.remove();
    filtered.forEach((archer, index) => {
      let row = this.rows.get(archer.id);
      if (!row) { row = document.createElement('li'); row.dataset.archer = archer.id;
        const button = document.createElement('button'); button.type = 'button'; button.className = 'arch-row';
        button.onclick = () => { this.selectedId = archer.id; this.followCurrent = false; this.render(); }; row.append(button); this.rows.set(archer.id, row); }
      const rank = packet.ranking.findIndex(a => a.id === archer.id) + 1, button = row.firstElementChild;
      button.classList.toggle('current', archer.id === packet.current?.id);
      button.setAttribute('aria-pressed', String(archer.id === (this.followCurrent ? current.id : this.selectedId)));
      button.innerHTML = `<span class="arch-place">${String(rank).padStart(2, '0')}</span><span class="arch-person"><b>${esc(text(archer.name, archer.en))}</b><small>#${archer.bib} · ${esc(text(archer.aimag, archer.aimagEn))} · ${esc(text(archer.rank, archer.rankEn))}</small></span><strong>${archer.hits}<small>/${archer.arrows || 0}</small></strong>`;
      if (board.children[index] !== row) board.insertBefore(row, board.children[index] ?? null);
    });
    if (!filtered.length) board.textContent = text('Тохирох харваач олдсонгүй.', 'No archers match.');
    if (focused?.isConnected && document.activeElement !== focused) focused.focus({preventScroll: true});
    const selected = packet.archers.find(a => a.id === (this.followCurrent ? current.id : this.selectedId)) ?? current;
    this.selectedId = selected.id;
    find('#arch-selected-name').textContent = '#' + selected.bib + ' · ' + text(selected.name, selected.en);
    find('#arch-selected-title').textContent = text(selected.rank, selected.rankEn);
    find('#arch-selected-home').textContent = text(selected.aimag, selected.aimagEn) + ' · ' + selected.club;
    find('#arch-selected-experience').textContent = selected.experience + ' ' + text('жил', 'years');
    find('#arch-selected-born').textContent = selected.born;
    find('#arch-selected-score').textContent = selected.hits + ' / ' + selected.arrows;
    find('#arch-selected-rounds').replaceChildren(...selected.roundScores.map((hits, r) => { const span = document.createElement('span'); span.textContent = `${r + 1}: ${hits}/4`; return span; }));
    find('#arch-follow-current').hidden = this.followCurrent;
    const champion = find('#arch-champion'); champion.hidden = !packet.done;
    if (packet.done) { champion.querySelector('b').textContent = text(packet.winner.name, packet.winner.en); champion.querySelector('small').textContent = `${packet.winner.hits} / 16 ` + text('онолт', 'hits'); }
    this.emit('archery', {...packet, paused: this.paused, cameraMode: this.cameraMode});
  }
}
