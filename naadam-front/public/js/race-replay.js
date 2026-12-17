import {validRacePacket} from './racing.js';

const t = (mn, en) => document.documentElement.dataset.lang === 'en' ? en : mn;
const clock = seconds => [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':');

// Expand only the requested frame. Never show a future split or finish time.
export function replayFrame(archive, second) {
  const {age, runId, startedAt, distance, simulationSpeed, roster, frames} = archive;
  const {order, finishedCount} = frames[second];
  const horses = order.map(([id, progress, speed, count], i) => {
    const h = roster[id];
    return {...h, rank: i + 1, progress, speed, splits: h.splits.slice(0, count),
      finishedAt: i < finishedCount ? h.finishedAt : null};
  });
  return {type: 'race', schemaVersion: 2, replay: true, demo: true, simulation: true,
    runId, age, second, startedAt, generatedAt: new Date(Date.parse(startedAt) + second * 1000).toISOString(),
    distance, simulationSpeed, horses, total: horses.length, finishedCount,
    status: finishedCount === horses.length ? 'finished' : 'racing', restartsIn: null};
}

export function validReplay(data, age) {
  return data?.version === 1 && data.age === age && Number.isFinite(Date.parse(data.startedAt))
    && Number.isInteger(data.duration) && data.duration > 0 && data.frames?.length === data.duration + 1
    && data.distance === 18000 && data.roster?.length === 100 && data.frames.at(-1).finishedCount === 100
    && data.roster.every((h, i) => h.id === i && Number.isInteger(h.bib) && typeof h.origin === 'string'
      && Array.isArray(h.splits) && h.splits.length === 18 && Number.isFinite(h.finishedAt))
    && data.frames.every(({order, finishedCount}) => Number.isInteger(finishedCount) && finishedCount >= 0
      && finishedCount <= 100 && order.length === 100 && new Set(order.map(row => row[0])).size === 100
      && order.every(([id, progress, speed, count]) => Number.isInteger(id) && id >= 0 && id < 100
        && Number.isFinite(progress) && progress >= 0 && progress <= 100 && Number.isFinite(speed) && speed >= 0
        && Number.isInteger(count) && count >= 0 && count <= 18))
    && validRacePacket(replayFrame(data, data.duration));
}

export class RaceReplay {
  constructor(onFrame, onExit) {
    this.onFrame = onFrame;
    this.onExit = onExit;
    this.panel = document.getElementById('race-replay');
    this.toggle = document.getElementById('race-replay-toggle');
    for (const name of ['list','watch','refresh','message','division','transport','play','seek','rate','time','live']) {
      this[name] = this.panel.querySelector('#rr-' + name);
    }
    this.refresh.onclick = () => this.load();
    this.watch.onclick = () => this.load(this.list.value);
    this.live.onclick = () => this.close();
    this.play.onclick = () => this.setPlaying(this.paused);
    this.seek.oninput = () => this.display(this.seek.valueAsNumber, true);
    this.rate.onchange = () => this.display(this.second, true);
  }

  open(age) {
    this.age = age;
    this.division.textContent = age;
    this.panel.hidden = false;
    this.toggle.setAttribute('aria-expanded', 'true');
    this.list.hidden = this.watch.hidden = true;
    this.load();
  }

  close() {
    this.request?.abort();
    clearTimeout(this.timer);
    this.toggle.setAttribute('aria-expanded', 'false');
    this.panel.hidden = this.live.hidden = this.transport.hidden = true;
    this.rate.value = '1';
    if (this.archive) {
      this.archive = null;
      this.onExit();
    }
  }

  async load(id = '') {
    this.request?.abort();
    const request = this.request = new AbortController();
    this.watch.disabled = this.list.disabled = this.refresh.disabled = true;
    this.message.textContent = t('Уншиж байна…', 'Loading…');
    try {
      const path = '/api/racing/replays' + (id ? '/' + encodeURIComponent(id) : '');
      const res = await fetch(path + '?age=' + encodeURIComponent(this.age), {signal: request.signal});
      if (!res.ok) throw new Error('Replay request failed');
      const data = await res.json();
      if (request.signal.aborted) return;
      this.message.textContent = '';
      if (!id) {
        if (data.age !== this.age || !Array.isArray(data.items)) throw new Error('Invalid replay list');
        const options = data.items.map(item => {
          const date = new Date(item.startedAt).toLocaleString('sv-SE', {timeZone:'Asia/Ulaanbaatar'});
          return new Option(date + '  ·  ' + clock(item.duration), item.id);
        });
        this.list.replaceChildren(...options);
        this.list.hidden = this.watch.hidden = !options.length;
        if (!options.length) this.message.textContent = t('Бүх морь барианд орсны дараа жагсаалтыг шинэчлээрэй.', 'Refresh after all horses finish.');
        return;
      }
      if (!validReplay(data, this.age)) throw new Error('Invalid replay');
      this.archive = data;
      this.transport.hidden = this.live.hidden = false;
      this.seek.max = data.duration;
      this.paused = false;
      this.display(0, true);
    } catch (error) {
      if (!request.signal.aborted) this.message.textContent = t('Давталтыг ачаалж чадсангүй. Жагсаалтыг шинэчлээд дахин оролдоорой.', 'Could not load replay. Refresh and try again.');
    } finally {
      if (!request.signal.aborted) this.watch.disabled = this.list.disabled = this.refresh.disabled = false;
    }
  }

  setPlaying(playing) {
    this.paused = !playing;
    this.display(playing && this.second === this.archive.duration ? 0 : this.second, true);
  }

  display(second, instant = false) {
    clearTimeout(this.timer);
    const duration = this.archive.duration;
    this.second = second;
    this.seek.value = second;
    this.time.textContent = clock(second) + ' / ' + clock(duration);
    this.seek.setAttribute('aria-valuetext', this.time.textContent);
    if (second === duration) this.paused = true;
    this.play.textContent = second === duration ? '↺' : this.paused ? '▶' : 'Ⅱ';
    this.play.setAttribute('aria-label', second === duration ? t('Эхнээс нь үзэх','Restart') :
      this.paused ? t('Үргэлжлүүлэх','Resume') : t('Түр зогсоох','Pause'));
    const interval = 1000 / Number(this.rate.value);
    if (!this.paused) this.timer = setTimeout(() => this.display(second + 1), interval);
    this.onFrame({...replayFrame(this.archive, second), motionMs: instant ? 0 : interval}, this.paused);
  }
}
