// 48-hour PM2.5 strip (hand-made SVG) and the "7 days vs normal here" line. Pure functions.
import { classify } from './indicators.js';

const ok = v => v != null && Number.isFinite(v);
const DAYS = ['vasárnap', 'hétfő', 'kedd', 'szerda', 'csütörtök', 'péntek', 'szombat'];
const fmt = v => ok(v) ? Math.round(v).toLocaleString('hu-HU') : '–';

export function dayName(dateStr, todayStr) {
  const diff = Math.round((Date.parse(dateStr + 'T12:00Z') - Date.parse(todayStr + 'T12:00Z')) / 864e5);
  if (diff === 0) return 'ma';
  if (diff === 1) return 'holnap';
  if (diff === 2) return 'holnapután';
  return DAYS[new Date(dateStr + 'T12:00Z').getUTCDay()];
}

// 7-day mean vs the same weeks in earlier years, plus the forecast peak of the next 4 days
export function weekVsNormal(vals, i, base) {
  const past = vals.slice(Math.max(0, i - 167), i + 1).filter(ok);
  const week = past.length >= 120 ? past.reduce((a, b) => a + b, 0) / past.length : null;
  const next = vals.slice(i + 1, i + 97).filter(ok);
  const peak = next.length ? Math.max(...next) : null;
  const normal = base?.pm2_5 ?? null;
  let trend = null;
  if (ok(week) && ok(normal) && normal > 0) {
    const r = week / normal;
    trend = r >= 1.2 ? { word: 'rosszabb a szokásosnál', arrow: '↗', cls: 'worse' }
      : r <= 0.8 ? { word: 'jobb a szokásosnál', arrow: '↘', cls: 'better' }
      : { word: 'szokásos', arrow: '→', cls: 'same' };
    trend.ratio = r;
  }
  return { week, normal, peak, trend, years: base?.years || [] };
}

export function weekLine(w) {
  if (!ok(w.week)) return '';
  const yrs = w.years.length ? ` (${w.years[0]}–${w.years[w.years.length - 1]})` : '';
  return `Elmúlt 7 nap átlaga: <b>${fmt(w.week)}</b> µg/m³` +
    (ok(w.normal) ? ` · ilyenkor itt szokásos: ${fmt(w.normal)}${yrs}` : '') +
    (w.trend ? ` · <span class="trend ${w.trend.cls}">${w.trend.arrow} ${w.trend.word}</span>` : '') +
    (ok(w.peak) ? ` · következő 4 nap csúcsa: ${fmt(w.peak)}` : '');
}

// times: local "YYYY-MM-DDTHH:00" strings; i: index of now; win: cleanest window (k counted from now)
export function stripSvg(times, vals, i, R, win, hours = 48) {
  const t = times.slice(i, i + hours), v = vals.slice(i, i + hours);
  const n = t.length; if (!n || !v.some(ok)) return '';
  const W = 360, top = 16, base = 84, H = 104, bw = W / hours;
  const max = Math.max(50, ...v.filter(ok)) * 1.08;
  const y = val => base - (val / max) * (base - top);
  const today = t[0].slice(0, 10);
  let s = `<svg viewBox="0 0 ${W} ${H}" class="strip" role="img" aria-label="PM2,5 a következő ${hours} órában">`;
  if (win && win.k + 2 <= n) {
    s += `<rect x="${win.k * bw}" y="${top - 4}" width="${bw * 2}" height="${base - top + 4}" class="win"/>` +
      `<text x="${(win.k + 1) * bw}" y="${top - 6}" class="star" text-anchor="middle">★</text>`;
  }
  for (let k = 0; k < n; k++) {
    if (!ok(v[k])) continue;
    const c = classify({ id: 'pm2_5', cls: 'eaqi' }, v[k], R);
    const day = dayName(t[k].slice(0, 10), today), h = +t[k].slice(11, 13);
    s += `<rect x="${(k * bw + 0.6).toFixed(1)}" y="${y(v[k]).toFixed(1)}" width="${(bw - 1.2).toFixed(1)}" height="${(base - y(v[k])).toFixed(1)}" fill="${c?.color || '#888'}"><title>${day} ${h} h: ${fmt(v[k])} µg/m³ (${c?.text || ''})</title></rect>`;
  }
  // WHO 24 h guideline line
  const yw = y(15);
  s += `<line x1="0" x2="${W}" y1="${yw}" y2="${yw}" class="ref"/><text x="${W - 2}" y="${yw - 2}" class="lab" text-anchor="end">WHO 15</text>`;
  s += `<line x1="0" x2="${W}" y1="${base}" y2="${base}" class="axis"/>`;
  s += `<text x="1" y="${base + 13}" class="lab b">most</text>`;
  for (let k = 1; k < n; k++) {
    const h = +t[k].slice(11, 13), x = k * bw;
    if (h === 0) {
      s += `<line x1="${x}" x2="${x}" y1="${top - 4}" y2="${base + 4}" class="mid"/>` +
        `<text x="${x + 3}" y="${base + 13}" class="lab b">${dayName(t[k].slice(0, 10), today)}</text>`;
    } else if ((h === 12 || h === 18) && k > 3) {   // 6 h would collide with the day name
      s += `<text x="${x}" y="${base + 13}" class="lab" text-anchor="middle">${h}</text>`;
    }
  }
  return s + '</svg>';
}
