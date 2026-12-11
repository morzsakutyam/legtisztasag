// Turns the raw source data into one plain "snapshot" object that the advice engine reads.
// Keeping this step separate lets the tests feed hand-made snapshots to the engine.
import { nowIndex } from './sources/openmeteo.js';
import { bandFromColor, CLOSE_KM, FRESH_MIN } from './sources/official.js';

const ok = v => v != null && Number.isFinite(v);
const mean = a => { const b = a.filter(ok); return b.length ? b.reduce((x, y) => x + y, 0) / b.length : null; };
const max = a => { const b = a.filter(ok); return b.length ? Math.max(...b) : null; };
const min = a => { const b = a.filter(ok); return b.length ? Math.min(...b) : null; };

function at(s, i) { if (!s) return null; for (let k = i; k >= Math.max(0, i - 2); k--) if (ok(s[k])) return s[k]; return null; }

// complete calendar-day means (local time) for yesterday, today and tomorrow: measured/modelled past hours
// plus forecast hours, so "today" is a whole-day estimate rather than a partial morning; null below 18 hours
export function fullDayMeans(times, s, i) {
  if (!s) return [];
  const today = times[i].slice(0, 10), day = n => new Date(Date.parse(today + 'T12:00Z') + n * 864e5).toISOString().slice(0, 10);
  return [-1, 0, 1].map(n => {
    const v = s.filter((x, k) => ok(x) && times[k].startsWith(day(n)));
    return v.length >= 18 ? mean(v) : null;
  });
}
// highest level held for 3 consecutive hours, from 2 hours ago to 24 hours ahead
export function sustained3h(s, i) {
  if (!s) return null;
  let best = null;
  for (let k = Math.max(0, i - 2); k + 2 < s.length && k <= i + 22; k++) {
    const w = s.slice(k, k + 3); if (!w.every(ok)) continue;
    const m = Math.min(...w); if (best == null || m > best) best = m;
  }
  return best;
}

// hours in a row at or above a level, in the run that contains "now" (past measured/modelled hours + forecast);
// 4/2011 VM Annex 3: more than 72 hours above the information threshold calls for alert-level measures
export function runHours(s, i, level) {
  if (!s || !ok(s[i]) || s[i] < level) return 0;
  let a = i, b = i;
  while (a - 1 >= 0 && ok(s[a - 1]) && s[a - 1] >= level) a--;
  while (b + 1 < s.length && ok(s[b + 1]) && s[b + 1] >= level) b++;
  return b - a + 1;
}

export function buildSnapshot(D, place, R, { correct = true } = {}) {
  const air = D.air, wx = D.wx;
  const snap = { tz: air?.tz || wx?.tz || null, cc: place?.cc || '', v: {}, avg24: {}, fc: {}, causes: {}, pollen: {}, wx: {} };
  if (air) {
    const h = air.hourly, i = nowIndex(h.time, air.offset, air.tz);
    snap.hour = +h.time[i].slice(11, 13);
    snap.times = h.time.slice(i, i + 25);
    snap.europe = h.ammonia?.some(ok) ?? false;
    for (const id of ['pm2_5', 'pm10', 'nitrogen_dioxide', 'ozone', 'sulphur_dioxide', 'carbon_monoxide']) {
      snap.v[id] = at(h[id], i);
      snap.avg24[id] = mean(h[id].slice(Math.max(0, i - 23), i + 1));
    }
    snap.fc.pm2_5 = h.pm2_5.slice(i, i + 25);
    snap.fc.ozone = h.ozone.slice(i, i + 25);
    snap.dailyPm10 = fullDayMeans(h.time, h.pm10, i);
    snap.sustained = {}; snap.series = {}; snap.nowI = i;
    for (const id of ['nitrogen_dioxide', 'sulphur_dioxide', 'ozone', 'carbon_monoxide']) { snap.sustained[id] = sustained3h(h[id], i); snap.series[id] = h[id]; }
    for (const id of ['dust', 'pm10_wildfires', 'residential_elementary_carbon', 'pm2_5_total_organic_matter', 'secondary_inorganic_aerosol'])
      snap.causes[id] = at(h[id], i);
    for (const id of ['alder_pollen', 'birch_pollen', 'grass_pollen', 'mugwort_pollen', 'olive_pollen', 'ragweed_pollen'])
      if (h[id]?.some(ok)) snap.pollen[id] = mean(h[id].slice(i, i + 24));   // classes are daily means
    snap.uvMax = max(h.uv_index.slice(i, i + 24 - snap.hour));                 // rest of today
  }
  if (wx) {
    const h = wx.hourly, i = nowIndex(h.time, wx.offset, wx.tz);
    snap.wx = {
      temp: at(h.temperature_2m, i), apparent: at(h.apparent_temperature, i), wind: at(h.wind_speed_10m, i),
      rh: at(h.relative_humidity_2m, i), blh: at(h.boundary_layer_height, i),
      inv: (wx.elevation ?? 0) > 1000 ? null : (at(h.temperature_850hPa, i) ?? NaN) - (at(h.temperature_2m, i) ?? NaN),
      capeMax: max(h.cape.slice(i, i + 12)), apparentMin: min(h.apparent_temperature.slice(i, i + 24)),
      uvMax: max(h.uv_index.slice(i, i + 24 - +h.time[i].slice(11, 13)))
    };
    if (!ok(snap.wx.inv)) snap.wx.inv = null;
    const d = wx.daily, today = h.time[i].slice(0, 10), k = d.time.indexOf(today);
    snap.wx.dailyMeans = k >= 0 ? d.temperature_2m_mean.slice(k, k + 5) : [];
    if (snap.uvMax == null) snap.uvMax = snap.wx.uvMax;
  }
  const sc = D.sc;
  snap.sensors = sc && sc.count ? { pm25: sc.pm25, count: sc.count, radiusKm: sc.radiusKm, humid: sc.humid } : null;
  snap.official = officialSnap(D.off, R, D.fetchedAt || Date.now());
  snap.warnings = D.warn?.here || [];
  // HungaroMet's official UV forecast for today (its region), when there is one
  const today = snap.times?.[0]?.slice(0, 10);
  const uv = today && D.uvhu?.days?.find(d => d.date === today);
  snap.uvOfficial = uv ? { max: uv.max, level: uv.level, region: D.uvhu.region } : null;
  snap.quakes = D.quake?.list || [];
  snap.flood = D.flood && !D.flood.none ? D.flood : null;
  snap.fires = D.fire?.count ? { n: D.fire.count, km: D.fire.nearestKm } : null;
  if (correct) applyCorrection(snap);
  return snap;
}

/* ---------- model anchored to a close station ---------- */
// The model is a ~10 km grid-cell estimate; a close station measures the real value now.
// Scale the model to the station now and let the correction fade out over FADE_H hours.
export const FADE_H = 24;
export function corrFactor(model, meas) {
  if (!ok(model) || !ok(meas) || model < 1) return null;
  return Math.min(4, Math.max(0.25, meas / model));
}
// k < from: past hours, unchanged; from → full correction, fading to none after `fade` hours
export function fadeSeries(vals, f, from = 0, fade = FADE_H) {
  return vals.map((v, k) => !ok(v) || k < from ? v : v * (1 + (f - 1) * Math.max(0, 1 - (k - from) / fade)));
}
// Only real hourly measurements from the last 90 minutes are used (never WAQI's index-derived estimates),
// so station and model refer to about the same hour. It can be switched off in Beállítások.
export const CORR_MAX_AGE_MIN = 90;
export function applyCorrection(snap) {
  const o = snap.official;
  if (!o?.close || o.estimate) return snap;
  const c = {};
  for (const id of ['pm2_5', 'pm10', 'nitrogen_dioxide', 'ozone', 'sulphur_dioxide']) {
    if (!(o.age?.[id] <= CORR_MAX_AGE_MIN)) continue;
    const f = corrFactor(snap.v[id], o.v?.[id]);
    if (f == null || Math.abs(f - 1) < 0.05) continue;
    c[id] = { f, model: snap.v[id] };
    snap.v[id] *= f;
    if (snap.fc?.[id]) snap.fc[id] = fadeSeries(snap.fc[id], f);
  }
  if (Object.keys(c).length) snap.correction = c;
  return snap;
}

// nearest official station: only hourly values from the last 3 hours count as "now"
export function officialSnap(o, R, now = Date.now()) {
  if (!o || o.none) return null;
  const vals = {}, age = {};
  for (const [k, x] of Object.entries(o.values || {}))
    if (x.avg === '1h' && ok(x.v) && now - x.t <= FRESH_MIN * 60000) { vals[k] = x.v; age[k] = Math.round((now - x.t) / 60000); }
  const band = o.color && now - (o.colorTime ?? 0) <= FRESH_MIN * 60000 ? bandFromColor(o.color, R?.families?.eaqi?.colors) : null;
  return { source: o.source, name: o.name, dist: o.dist, close: o.dist <= CLOSE_KM, v: vals, age, band,
    estimate: o.source === 'WAQI',   // AQI converted back to µg/m³: shown and used, but not as a precise measurement
    elements: o.elements || [],      // what the station measures (HungaroMet map), for explaining its label
    usable: Object.keys(vals).length > 0 || band != null };
}
