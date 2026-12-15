import {RACE_PACKS, raceGroup, raceStats} from './racing.js';

const t = (mn, en) => document.documentElement.dataset.lang === 'en' ? en : mn;
const format = speed => speed == null ? '—' : speed.toFixed(1);
const unit = () => t('км/ц', 'km/h');

export class RaceDashboard {
  constructor(host) {
    this.host = host;
    this.plot = host.querySelector('.rs-plot');
    this.bins = host.querySelector('.rs-bins');
    this.inspect = null;
    const inspect = event => {
      const bin = event.target.closest('[data-km]');
      this.inspect = bin ? Number(bin.dataset.km) : null;
      this.readout();
    };
    this.bins.addEventListener('pointerover', inspect);
    this.bins.addEventListener('focusin', inspect);
    this.bins.addEventListener('click', inspect);
    this.bins.addEventListener('pointerleave', () => {
      if (!this.bins.contains(document.activeElement)) { this.inspect = null; this.readout(); }
    });
    this.bins.addEventListener('focusout', () => { this.inspect = null; this.readout(); });
  }

  update({sorted, pack, selected, distance = 18000, runId, paused}) {
    const horses = raceGroup(sorted, pack, selected);
    const stats = raceStats(horses, distance, sorted[0]);
    const finished = horses.length > 0 && stats.finished === horses.length;
    const compare = horses !== sorted ? raceStats(sorted, distance).splits : [];
    const scope = selected != null && horses.length ? '#' + horses[0].bib + ' · ' + t(horses[0].name, horses[0].en)
      : pack != null ? t('Байр ', 'Ranks ') + RACE_PACKS[pack].label
      : t('Бүх морь', 'All horses');
    const key = [runId, pack, selected].join('/');
    if (this.key !== key) { this.inspect = null; this.key = key; }
    this.splits = stats.splits;
    const set = (name, value) => { this.host.querySelector('.rs-' + name).textContent = value; };
    set('scope', scope + (paused ? t(' · Түр зогссон', ' · Paused') : ''));
    set('mean-label', finished ? t('Уралдааны дундаж', 'Race average') :
      selected != null ? t('Одоогийн хурд', 'Current speed') : t('Одоогийн дундаж', 'Moving average speed'));
    set('peak-label', selected != null ? t('Хамгийн хурдан км', 'Fastest km') :
      finished ? t('Хамгийн өндөр дундаж', 'Best race average') : t('Дээд хурд', 'Top speed'));
    set('gap-label', selected != null ? t('Тэргүүлэгчээс', 'Behind leader') : t('Эхний ба сүүлийн зай', 'Front to back'));
    set('average', format(stats.average));
    set('fastest', format(stats.fastest));
    set('spread', stats.spread == null ? '—' : Math.round(stats.spread).toLocaleString('en-US'));
    set('finished', stats.finished + ' / ' + horses.length);
    this.host.querySelector('.rs-compare').hidden = !compare.length;
    this.draw(compare);
    this.readout();
  }

  draw(compare) {
    const splits = this.splits;
    const speeds = [...splits, ...compare].map(s => s.speed).filter(Number.isFinite);
    // A common, labelled scale for both series, including a single completed km.
    const low = speeds.length ? Math.floor((Math.min(...speeds) - 1) / 5) * 5 : 25;
    const high = speeds.length ? Math.ceil((Math.max(...speeds) + 1) / 5) * 5 : 55;
    const x = i => (i + .5) / splits.length * 100;
    const y = v => (high - v) / (high - low) * 100;
    this.host.querySelector('.rs-axis').innerHTML = [high, (low + high) / 2, low].map(v => '<span>' + v + '</span>').join('');
    const path = series => series.filter(s => s.count).map((s, i) => (i ? 'L' : 'M') + x(i) + ' ' + y(s.speed)).join(' ');
    const line = path(splits), last = splits.filter(s => s.count).length - 1;
    this.plot.querySelector('.rs-trend').setAttribute('d', line);
    this.plot.querySelector('.rs-area').setAttribute('d', line ? line + 'V100H' + x(0) + 'Z' : '');
    this.plot.querySelector('.rs-reference').setAttribute('d', path(compare));
    this.plot.querySelector('.rs-empty').hidden = speeds.length > 0;
    if (this.bins.children.length !== splits.length) {
      this.bins.innerHTML = splits.map((s, i) => '<button type="button" data-km="' + i + '"><span>' + s.km + '</span></button>').join('');
    }
    this.latest = last;
    splits.forEach((s, i) => {
      const bin = this.bins.children[i];
      bin.disabled = !s.count;
      bin.style.setProperty('--y', s.count ? y(s.speed) + '%' : '0%');
      bin.setAttribute('aria-label', s.km + t(' км · ', ' km · ') + format(s.speed) + ' ' + unit() + ' · ' + s.count + t(' морь', ' horses'));
    });
  }

  readout() {
    const i = this.splits[this.inspect]?.count ? this.inspect : this.latest;
    const split = this.splits[i], previous = this.splits[i - 1];
    const delta = previous ? Number((split.speed - previous.speed).toFixed(1)) : null;
    for (const bin of this.bins.children) bin.classList.toggle('inspected', Number(bin.dataset.km) === i);
    this.host.querySelector('.rs-km').textContent = split ? i + '–' + split.km + t(' км', ' km') : '—';
    this.host.querySelector('.rs-value').textContent = split ? format(split.speed) + ' ' + unit() : '';
    this.host.querySelector('.rs-change').textContent = delta == null ? '' : t('Өмнөх км-ээс ', 'Vs previous km ') + (delta > 0 ? '+' : '') + format(delta) + ' ' + unit();
    this.host.querySelector('.rs-count').textContent = split ? split.count + t(' морь туулсан', ' horses completed') : '';
  }
}
