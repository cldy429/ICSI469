import {WrestlingTrackingField} from './field.js';

const MAX_BOUTS = 16;
const PHASES = {approach: 'Ойртож байна', grapple: 'Барьц авсан', separate: 'Барьц салсан', finished: 'Барилдаан дууслаа'};
const validId = id => Number.isInteger(id) && id >= 0 && id < 512;
const text = (mn, en) => document.documentElement.dataset.lang === 'en' ? en : mn;
const clock = seconds => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

export function validTournamentPacket(packet) {
  return packet?.type === 'wrestling' && packet.schemaVersion === 2 && typeof packet.runId === 'string'
    && Number.isInteger(packet.sequence) && packet.sequence >= 0
    && Number.isInteger(packet.second) && packet.second >= 0 && packet.second <= packet.duration
    && Number.isInteger(packet.round) && packet.round >= 1 && packet.round <= 9
    && packet.totalWrestlers === 512 && packet.totalBouts === 511
    && Number.isInteger(packet.completedBouts) && packet.completedBouts >= 0 && packet.completedBouts <= 511
    && packet.remainingWrestlers === 512 - packet.completedBouts
    && ['running', 'round-break', 'finished'].includes(packet.status)
    && Array.isArray(packet.rounds) && packet.rounds.length === 9
    && packet.rounds.every((round, i) => round.number === i + 1 && round.total === 512 / 2 ** (i + 1)
      && Number.isInteger(round.completed) && round.completed >= 0 && round.completed <= round.total
      && (round.number <= packet.round || round.completed === 0))
    && packet.rounds.reduce((sum, round) => sum + round.completed, 0) === packet.completedBouts
    && Array.isArray(packet.recentResults) && packet.recentResults.length <= 16
    && Array.isArray(packet.bouts) && packet.bouts.length <= MAX_BOUTS
    && packet.bouts.every(bout => typeof bout?.id === 'string' && bout.round === packet.round
      && Number.isInteger(bout.slot) && bout.slot >= 0 && bout.slot < MAX_BOUTS && PHASES[bout.phase]
      && Array.isArray(bout.wrestlers) && bout.wrestlers.length === 2
      && bout.wrestlers.every(wrestler => validId(wrestler?.id)
        && ['wrestling', 'winner', 'fallen'].includes(wrestler.state)
        && [wrestler.x, wrestler.y].every(value => Number.isFinite(value) && value >= 0 && value <= 100))
      && (bout.phase !== 'finished' || (bout.wrestlers.some(w => w.id === bout.winner && w.state === 'winner')
        && bout.wrestlers.some(w => w.id === bout.loser && w.state === 'fallen') && bout.winner !== bout.loser)))
    && new Set(packet.bouts.map(bout => bout.slot)).size === packet.bouts.length
    && new Set(packet.bouts.flatMap(bout => bout.wrestlers.map(wrestler => wrestler.id))).size === packet.bouts.length * 2
    && packet.activeBouts === packet.bouts.filter(bout => bout.phase !== 'finished').length
    && (packet.status !== 'finished' || packet.completedBouts === 511 && validId(packet.champion) && packet.bouts.length === 0);
}

export class WrestlingTracker {
  constructor(root, {describe, ranks, prepare, onPick, onCheer, onFrame}) {
    Object.assign(this, {root, describe, ranks, prepare, onPick, onCheer, onFrame});
    const find = selector => root.querySelector(selector);
    this.panel = find('#wt-pair-panel');
    this.closeButton = find('#wt-close');
    this.phase = find('#wt-phase');
    this.fullscreen = find('#wt-fullscreen');
    this.rankLegend = find('#wt-rank-legend');
    this.crowdMeter = find('#wt-crowd-meter');
    this.dataStatus = find('#wt-data-status');
    this.speedSelect = find('#wt-speed');
    this.replay = find('#wt-replay');
    this.speed = Number(new URLSearchParams(location.search).get('speed'));
    if (![1, 5, 10].includes(this.speed)) this.speed = 1;
    this.speedSelect.value = this.speed;
    this.selected = null;
    this.slotBouts = Array(MAX_BOUTS).fill(null);
    this.wrestlers = [...root.querySelectorAll('[data-wrestler]')];
    this.field = new WrestlingTrackingField(find('#wrestling-field'), MAX_BOUTS,
      (slot, marker) => this.selectBout(slot, marker));
    this.dataStatus.querySelector('button').onclick = () => this.connect();
    this.wrestlers.forEach((button, side) => button.onclick = () => {
      const bout = this.slotBouts[this.selected];
      if (bout) this.pickProfile(bout.wrestlers[side].id);
    });
    this.closeButton.onclick = () => this.closePanel(true);
    this.replay.onclick = () => this.reset();
    this.speedSelect.onchange = () => {
      this.speed = Number(this.speedSelect.value);
      const url = new URL(location.href);
      url.searchParams.set('speed', this.speed);
      history.replaceState(null, '', url);
      this.closePanel();
      if (this.active) this.connect();
    };
    this.roundsHost = document.querySelector('#wt-rounds');
    this.resultsHost = document.querySelector('#wt-results');
    this.resultsLatest = document.querySelector('#wt-results-latest');
    this.resultsLatest.onclick = () => {
      this.selectedRound = null;
      this.historyGeneration = (this.historyGeneration ?? 0) + 1;
      this.renderSummary();
    };
    root.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !this.panel.hidden) { event.preventDefault(); this.closePanel(true); }
    });
    this.setupFullscreen();
  }

  setupFullscreen() {
    this.fullscreen.hidden = !document.fullscreenEnabled;
    this.fullscreen.onclick = async () => {
      try {
        if (document.fullscreenElement === this.root) await document.exitFullscreen();
        else await this.root.requestFullscreen();
      } catch (error) { console.warn('Could not toggle stadium fullscreen', error); }
    };
  }

  sync(active) {
    if (this.active === active) return;
    this.active = active;
    if (active) this.connect();
    else { this.stop(); this.closePanel(); this.renderCrowd(null); }
  }

  stop() { this.stream?.close(); this.stream = null; }
  status(message, retry = false) {
    this.dataStatus.hidden = !message;
    this.dataStatus.querySelector('span').textContent = message;
    this.dataStatus.querySelector('button').hidden = !retry;
  }
  connection(message) { this.root.querySelector('#wt-connection').textContent = message; }

  connect() {
    this.stop();
    this.root.dataset.profilesReady = 'false';
    this.field.boutLayer.style.display = 'none';
    this.status(text('Бөхчүүдийн мэдээллийг бэлдэж байна…', 'Preparing wrestler profiles…'));
    this.connection(text('Холбогдож байна…', 'Connecting…'));
    const stream = this.stream = new EventSource(`/api/wrestling/events?speed=${this.speed}`);
    let latestRun = null, latestSequence = -1, pending = null, preparing = false;
    const drain = async () => {
      if (preparing) return;
      preparing = true;
      try {
        while (pending && this.stream === stream) {
          const packet = pending; pending = null;
          const ids = packet.bouts.flatMap(bout => bout.wrestlers.map(wrestler => wrestler.id));
          if (packet.champion !== null) ids.push(packet.champion);
          try { await this.prepare(ids); }
          catch {
            if (this.stream === stream) this.status(text('Бөхчүүдийн мэдээллийг татаж чадсангүй.', 'Could not prepare the profiles.'), true);
            continue;
          }
          if (this.stream !== stream) return;
          if (pending) continue; // Never replay a backlog of obsolete camera frames.
          this.apply(packet);
        }
      } finally { preparing = false; }
    };
    stream.onmessage = event => {
      if (this.stream !== stream) return;
      let packet;
      try { packet = JSON.parse(event.data); } catch { return; }
      if (!validTournamentPacket(packet) || packet.speed !== this.speed) return;
      if (packet.runId !== latestRun) { latestRun = packet.runId; latestSequence = -1; }
      if (packet.sequence <= latestSequence) return;
      latestSequence = packet.sequence;
      pending = packet;
      drain().catch(error => console.warn('Could not render tournament frame', error));
    };
    stream.onerror = () => {
      if (this.stream !== stream) return;
      this.connection(text('Дахин холбогдож байна…', 'Reconnecting…'));
      this.root.dataset.connection = 'reconnecting';
      if (!this.packet) this.status(text('Холболтыг дахин оролдож байна…', 'Retrying the connection…'), true);
      // EventSource reconnects to the same backend timeline; no local random outcomes.
    };
  }

  apply(packet) {
    const previous = this.packet;
    if (previous?.runId !== packet.runId) { this.selectedRound = null; this.closePanel(); }
    this.packet = packet;
    this.slotBouts = Array(MAX_BOUTS).fill(null);
    packet.bouts.forEach(bout => { this.slotBouts[bout.slot] = bout; });
    if (this.selected !== null && this.slotBouts[this.selected]?.id !== this.selectedBoutId) this.closePanel();
    this.updateNames();
    this.field.update(this.slotBouts, previous?.runId === packet.runId);
    this.renderSelected();
    this.renderCrowd(packet.crowd);
    this.renderSummary();
    this.root.dataset.profilesReady = 'true';
    this.root.dataset.round = packet.round;
    this.root.dataset.status = packet.status;
    this.root.dataset.connection = 'connected';
    this.connection(text('Шууд демо', 'Live demo'));
    this.status('');
    this.onFrame?.(packet);
  }

  updateNames() {
    this.field.setWrestlers(this.slotBouts.map(bout => bout?.wrestlers.map(wrestler => this.describe(wrestler.id)) ?? null));
    if (this.selected !== null) this.updateSelectedNames();
  }
  updateRankLegend() {
    this.rankLegend.replaceChildren(...this.ranks().map(({label, color, symbol}) => {
      const item = document.createElement('li'), mark = document.createElement('span');
      mark.textContent = symbol; mark.style.color = color;
      item.append(mark, label);
      return item;
    }));
  }
  updateSelectedNames() {
    const bout = this.slotBouts[this.selected];
    if (!bout) return;
    this.wrestlers.forEach((button, side) => {
      const wrestler = bout.wrestlers[side], info = this.describe(wrestler.id);
      button.disabled = !info.hasProfile;
      button.style.setProperty('--wt-rank', info.rank.color);
      button.querySelector('[data-rank-mark]').textContent = info.rank.symbol;
      button.querySelector('[data-name]').textContent = info.name;
      button.querySelector('[data-rank-title]').textContent = info.title;
    });
  }
  selectBout(slot, marker) {
    const bout = this.slotBouts[slot];
    if (!bout) return;
    this.selected = slot; this.selectedBoutId = bout.id; this.trigger = marker;
    this.field.select(slot);
    this.updateSelectedNames(); this.renderSelected();
    this.panel.hidden = false;
    this.pickProfile(bout.wrestlers[Number(marker.dataset.side)].id);
  }
  async pickProfile(id) {
    if (document.fullscreenElement === this.root) await document.exitFullscreen();
    this.onPick(id);
  }
  closePanel(restoreFocus = false) {
    this.panel.hidden = true; this.selected = null; this.selectedBoutId = null;
    this.field.select(null);
    if (restoreFocus) this.trigger?.focus({preventScroll: true});
    this.trigger = null;
  }
  renderSelected() {
    const bout = this.slotBouts[this.selected];
    if (!bout) return;
    this.panel.dataset.phase = bout.phase;
    this.phase.textContent = bout.phase === 'finished'
      ? this.describe(bout.winner).shortName + text(' давлаа', ' won') : PHASES[bout.phase];
    bout.wrestlers.forEach((wrestler, side) => {
      const state = wrestler.state === 'winner' ? '✓ ' : wrestler.state === 'fallen' ? '↓ ' : '';
      this.wrestlers[side].querySelector('[data-position]').textContent = `${state}X ${wrestler.x.toFixed(1)}% · Y ${wrestler.y.toFixed(1)}%`;
    });
  }

  renderCrowd(crowd) {
    const level = crowd?.level ?? 1;
    if (level !== this.crowdLevel) {
      if (level >= 3 && level > (this.crowdLevel ?? 1)) this.onCheer?.(level);
      this.crowdLevel = level;
      this.crowdMeter.dataset.level = level;
      this.crowdMeter.querySelector('.wt-crowd-bars').setAttribute('aria-valuenow', level);
      [...this.crowdMeter.querySelector('.wt-crowd-bars').children].forEach((bar, i) => bar.classList.toggle('on', i < level));
      this.crowdMeter.querySelector('#wt-crowd-value').textContent = `${level} / 5`;
      this.field.setCrowdLevel(level);
    }
    const label = crowd?.event === 'win' ? text('Бөх давлаа', 'Bout won') : crowd?.event === 'move' ? text('Мэх хийлээ', 'Wrestling move') : '';
    const event = this.crowdMeter.querySelector('#wt-crowd-event');
    event.textContent = label; event.hidden = !label;
    const chant = level === 5 ? crowd?.chant ?? '' : '';
    if (chant !== this.crowdMeter.querySelector('#wt-crowd-chant').textContent) {
      this.crowdMeter.querySelector('#wt-crowd-chant').textContent = chant;
      this.field.setCrowdChant(chant);
    }
  }

  renderSummary() {
    const packet = this.packet;
    if (!packet) return;
    this.root.querySelector('#wt-round').textContent = text(`${packet.round}-р даваа`, `Round ${packet.round}`);
    this.root.querySelector('#wt-active').textContent = packet.activeBouts;
    this.root.querySelector('#wt-remaining').textContent = packet.remainingWrestlers;
    this.root.querySelector('#wt-time').textContent = clock(packet.second);
    const progress = this.root.querySelector('#wt-progress');
    progress.max = packet.totalBouts; progress.value = packet.completedBouts;
    this.replay.hidden = packet.status !== 'finished';
    const champion = this.root.querySelector('#wt-champion');
    champion.hidden = packet.status !== 'finished';
    if (!champion.hidden) {
      champion.querySelector('b').textContent = text(packet.championName, packet.championNameEn);
      champion.querySelector('button').onclick = () => this.onPick(packet.champion);
    }
    document.querySelector('#wt-summary').textContent = packet.status === 'finished'
      ? text('9 даваа · 511 барилдаан дууслаа. Тэмцээний түрүү тодорлоо.', '9 rounds · 511 bouts complete. The champion is decided.')
      : packet.status === 'round-break'
        ? packet.nextRoundAt === null
          ? text('9-р давааны сүүлийн барилдаан дууслаа. Түрүү бөх тодорч байна…', 'The final bout is complete. Confirming the champion…')
          : text(`${packet.round}-р даваа дууслаа · ${packet.round + 1}-р даваа ${packet.nextRoundAt - packet.second} секундын дараа эхэлнэ.`, `Round ${packet.round} complete · next round in ${packet.nextRoundAt - packet.second}s.`)
        : text(`${packet.round}-р даваа: ${packet.roundCompleted} / ${packet.roundTotal} барилдаан дууссан · ${packet.waitingBouts} хос хүлээж байна.`, `Round ${packet.round}: ${packet.roundCompleted} / ${packet.roundTotal} complete · ${packet.waitingBouts} pairs waiting.`);
    if (!this.roundsHost.children.length) this.roundsHost.replaceChildren(...packet.rounds.map(round => {
      const button = document.createElement('button');
      button.type = 'button'; button.dataset.round = round.number;
      button.onclick = () => { this.selectedRound = round.number; this.historyCount = -1; this.renderSummary(); };
      return button;
    }));
    [...this.roundsHost.children].forEach((button, i) => {
      const round = packet.rounds[i];
      button.dataset.status = round.status;
      button.setAttribute('aria-pressed', String(this.selectedRound === round.number));
      button.textContent = `${round.number} · ${round.completed}/${round.total}`;
    });
    this.resultsLatest.hidden = this.selectedRound === null || this.selectedRound === undefined;
    if (this.selectedRound) {
      const count = packet.rounds[this.selectedRound - 1].completed;
      if (count !== this.historyCount) { this.historyCount = count; this.loadHistory(this.selectedRound); }
    } else this.renderResults(packet.recentResults);
  }
  async loadHistory(round) {
    const generation = this.historyGeneration = (this.historyGeneration ?? 0) + 1;
    try {
      const response = await fetch(`/api/wrestling/results?speed=${this.speed}&round=${round}&limit=64`);
      if (!response.ok) throw new Error('Results unavailable');
      const data = await response.json();
      if (generation === this.historyGeneration && this.selectedRound === round && data.runId === this.packet?.runId) this.renderResults(data.items);
    } catch {
      if (generation === this.historyGeneration) this.resultsHost.textContent = text('Үр дүнг татаж чадсангүй.', 'Could not load results.');
    }
  }
  renderResults(results) {
    document.querySelector('#wt-results-title').textContent = this.selectedRound
      ? text(`${this.selectedRound}-р даваа · сүүлийн 64 үр дүн`, `Round ${this.selectedRound} · latest 64 results`) : text('Сүүлийн барилдаанууд', 'Latest results');
    this.resultsHost.replaceChildren(...results.map(result => {
      const row = document.createElement('li'), winner = document.createElement('button'), loser = document.createElement('button');
      row.dataset.resultId = result.id;
      const prefix = document.createElement('span'); prefix.textContent = `${result.round}-р даваа · ${clock(result.endedAt)}`;
      winner.type = loser.type = 'button';
      winner.className = 'wt-result-winner';
      winner.textContent = '✓ ' + text(result.winnerName, result.winnerNameEn);
      loser.textContent = '↓ ' + text(result.loserName, result.loserNameEn);
      winner.onclick = () => this.onPick(result.winner); loser.onclick = () => this.onPick(result.loser);
      row.append(prefix, winner, loser); return row;
    }));
    if (!results.length) this.resultsHost.textContent = text('Энэ давааны барилдаануудын үр дүн энд гарна.', 'Results will appear here as bouts finish.');
  }
  async reset() {
    this.replay.disabled = true;
    try {
      const response = await fetch(`/api/wrestling/reset?speed=${this.speed}`, {method: 'POST'});
      if (!response.ok) throw new Error('Could not start a new demo');
      this.connect();
    } catch { this.status(text('Шинэ демо эхлүүлж чадсангүй.', 'Could not start a new demo.'), true); }
    finally { this.replay.disabled = false; }
  }
}
