// "Összehasonlítás": favourite places side by side. One row per place, built from the same
// snapshot + advice engine as the Most view, so a row never disagrees with that place's Most screen.
import { nowIndex } from './sources/openmeteo.js';
import { buildSnapshot, fadeSeries } from './snapshot.js';
import { advise } from './advice.js';
import { weekVsNormal } from './strip.js';
import { inkOn } from './indicators.js';

const ok = v => v != null && Number.isFinite(v);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = v => ok(v) ? Math.round(v).toLocaleString('hu-HU') : '–';

// pure: one comparison row from a place's loaded data
export function compareRow(place, D, R, A, prof) {
  const air = D?.air;
  if (!air) return { place, error: 'nincs modelladat' };
  const snap = buildSnapshot(D, place, R, { correct: prof?.correct !== false });
  const adv = advise(snap, A, R, prof);
  const i = nowIndex(air.hourly.time, air.offset, air.tz), corr = snap.correction?.pm2_5;
  const series = corr ? fadeSeries(air.hourly.pm2_5, corr.f, i) : air.hourly.pm2_5;
  const w = weekVsNormal(series, i, D.base);
  return {
    place, verdict: adv.verdict, pm: adv.pm.v, pmFrom: adv.pm.from, conf: adv.conf.dots,
    week: w.week, peak: w.peak, trend: w.trend, main: adv.verdict && adv.verdict.i >= 2 ? adv.verdict.short : '',
    flags: adv.flags.filter(f => f.sev >= 2 || f.id === 'warning').length, window: adv.window?.label || ''
  };
}

// sort keys: favourites order, cleanest now, cleanest over the next 4 days
export function sortRows(rows, by) {
  const key = r => r.error ? Infinity : by === 'now' ? (r.verdict?.i ?? 9) * 1000 + (r.pm ?? 999) : by === 'peak' ? (r.peak ?? r.pm ?? 9999) : 0;
  return by === 'fav' ? rows : [...rows].sort((a, b) => key(a) - key(b));
}

const FROM = { modell: '', szenzorok: 'sz', hivatalos: 'h' };
export function viewCompare(rows, by, loading) {
  const seg = [['fav', 'kedvencek'], ['now', 'legtisztább most'], ['peak', 'legtisztább 4 nap']]
    .map(([v, l]) => `<button type="button" data-sort="${v}" aria-pressed="${by === v}">${l}</button>`).join('');
  const body = sortRows(rows, by).map(r => {
    const name = `<b>${esc(r.place.name)}</b>${r.flags ? ` <span class="cflag" title="figyelmeztetés / zászló">⚑${r.flags}</span>` : ''}`;
    if (r.loading) return `<tr><td>${name}</td><td colspan="4" class="mute">betöltés…</td></tr>`;
    if (r.error) return `<tr><td>${name}</td><td colspan="4" class="mute">${esc(r.error)}</td></tr>`;
    const v = r.verdict;
    return `<tr data-open="${r.idx}" tabindex="0">
      <td>${name}${r.window ? `<div class="mute small">★ ${esc(r.window)} h</div>` : ''}</td>
      <td><span class="chip" style="--c:${v?.color || '#ccc'};--ink:${inkOn(v?.color)}">${esc(v?.text || '–')}</span><div><b>${fmt(r.pm)}</b>${FROM[r.pmFrom] ? `<sup title="${r.pmFrom}">${FROM[r.pmFrom]}</sup>` : ''}${r.main && r.main !== 'PM2,5' ? ` <span class="mute small">${esc(r.main)}</span>` : ''}</div></td>
      <td>${fmt(r.week)}${r.trend ? ` <span class="trend ${r.trend.cls}" title="${r.trend.word}">${r.trend.arrow}</span>` : ''}</td>
      <td>${fmt(r.peak)}</td>
      <td class="dots" title="megbízhatóság">${'●'.repeat(r.conf || 0)}${'○'.repeat(3 - (r.conf || 0))}</td>
    </tr>`;
  }).join('');
  return `<div class="card">
    <div class="row gap" style="justify-content:space-between;flex-wrap:wrap"><h2>Kedvenc helyek</h2><div class="seg" role="group" aria-label="Rendezés">${seg}</div></div>
    <table class="tbl cmp"><thead><tr><th>Hely</th><th>Most<br><small>PM2,5</small></th><th>7 nap<br><small>átlag</small></th><th>4 nap<br><small>csúcs</small></th><th></th></tr></thead>
    <tbody>${body}</tbody></table>
    <p class="mute">PM2,5 µg/m³. „Most” ugyanaz, mint a hely Most nézetében (a beállított szinttel; <sup>h</sup> = hivatalos állomás, <sup>sz</sup> = közeli szenzorok). 7 nap: modell, ↗ rosszabb / ↘ jobb a szokásosnál. 4 nap csúcs: modell-előrejelzés. ★ = a legtisztább 2 óra 24 órán belül. Koppints egy sorra a részletekért.${loading ? ' Betöltés…' : ''}</p>
  </div>`;
}
