// Step 9 sources: German UBA stations (via proxy), WAQI (own token, or via a private proxy),
// EFFIS burnt areas, GloFAS river flow, sea state, USGS earthquakes. Pure helpers are exported for the tests.
import { proxyGet, proxyBase } from '../proxy.js';
import { distKm } from './official.js';
import { wallClock } from './openmeteo.js';

const ok = v => v != null && Number.isFinite(v);
const getJson = (u, signal) => fetch(u, { signal }).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });

/* ---------- Germany: Umweltbundesamt ---------- */
// airquality entries: "start" → [end, total index, incomplete, [component, value, index, y], ...]
// Times are fixed CET (UTC+1) all year: the API labels them "date start (CET)", with no summer time.
// PM10, PM2.5, NO₂, O₃: one-hour means (checked 2026-12-08: the PM10 values equal the API's hourly
// "1SMW" series, not the floating daily mean). CO: averaging period not checked, so it is kept out of "now".
const UBA_COMP = { 1: 'pm10', 2: 'carbon_monoxide', 3: 'ozone', 4: 'sulphur_dioxide', 5: 'nitrogen_dioxide', 9: 'pm2_5' };
export const ubaTime = s => Date.parse(String(s).replace(' ', 'T') + '+01:00');
export function ubaLatest(body) {
  const rows = Object.values(body?.data || {})[0] || {};
  const values = {};
  for (const start of Object.keys(rows).sort()) {
    const [end, , , ...comps] = rows[start];
    const t = ubaTime(end);
    for (const [c, v] of comps) {
      const id = UBA_COMP[c]; if (!id || v == null || v === '' || !ok(+v)) continue;
      values[id] = { v: id === 'carbon_monoxide' ? +v * 1000 : +v, t, avg: id === 'carbon_monoxide' ? '8h' : '1h' };
    }
  }
  return values;
}
export async function fetchUba(profile, lat, lon, signal) {
  const k = 'lt_uba_stations';
  let list = null;
  try { const c = JSON.parse(localStorage.getItem(k) || 'null'); if (c && Date.now() - c.at < 7 * 864e5) list = c.list; } catch { /* ignore */ }
  if (!list) {
    list = (await proxyGet(profile, '/uba/stations', signal)).body.stations;
    try { localStorage.setItem(k, JSON.stringify({ at: Date.now(), list })); } catch { /* quota */ }
  }
  // the station list includes closed ones without an end date (UBA prefixes them "z", e.g. "zDDR_…")
  // and some that report nothing: try the three nearest open ones, keep the first with values
  const near = list.filter(s => !/^z/i.test(s[1])).map(([code, name, la, lo]) => ({ code, name, lat: la, lon: lo, dist: distKm(lat, lon, la, lo) }))
    .filter(s => s.dist <= 40).sort((a, b) => a.dist - b.dist).slice(0, 3);
  for (const st of near) {
    const values = ubaLatest((await proxyGet(profile, `/uba/airquality/${st.code}`, signal)).body);
    if (Object.keys(values).length) return { source: 'UBA', licence: 'Umweltbundesamt mit Daten der Messnetze der Länder und des Bundes', name: st.name, dist: st.dist, lat: st.lat, lon: st.lon, values, band: null };
  }
  return null;
}

/* ---------- WAQI: the user's own token, or a private proxy that keeps its owner's token secret ---------- */
// WAQI gives US-EPA sub-indices (pre-2024 breakpoints), not concentrations: convert PM back to µg/m³
const EPA = {
  pm2_5: [[0, 12, 0, 50], [12.1, 35.4, 51, 100], [35.5, 55.4, 101, 150], [55.5, 150.4, 151, 200], [150.5, 250.4, 201, 300], [250.5, 350.4, 301, 400], [350.5, 500.4, 401, 500]],
  pm10: [[0, 54, 0, 50], [55, 154, 51, 100], [155, 254, 101, 150], [255, 354, 151, 200], [355, 424, 201, 300], [425, 504, 301, 400], [505, 604, 401, 500]]
};
export function aqiToConc(id, aqi) {
  if (!ok(aqi) || !EPA[id]) return null;
  const seg = EPA[id].find(([, , lo, hi]) => aqi <= hi) || EPA[id].at(-1);
  const [cl, ch, il, ih] = seg;
  return cl + (Math.max(il, Math.min(ih, aqi)) - il) * (ch - cl) / (ih - il);
}
export function waqiStation(j, lat, lon) {
  const d = j?.data;
  if (j?.status !== 'ok' || !d?.city?.geo) return null;
  const [la, lo] = d.city.geo.map(Number), t = Date.parse(d.time?.iso);
  const values = {};
  for (const id of ['pm2_5', 'pm10']) {
    const v = aqiToConc(id, d.iaqi?.[id === 'pm2_5' ? 'pm25' : 'pm10']?.v);
    if (ok(v)) values[id] = { v, t, avg: '1h', note: 'WAQI-indexből visszaszámolva' };
  }
  return { source: 'WAQI', licence: `World Air Quality Index Project és az eredeti mérőhálózat: ${(d.attributions || []).map(a => a.name).filter(n => n && !/World Air Quality/i.test(n)).join(', ') || 'ismeretlen'} (nem validált valós idejű adat)`,
    name: d.city.name, dist: distKm(lat, lon, la, lo), lat: la, lon: lo, values, band: null };
}
export async function fetchWaqi(token, lat, lon, signal) {
  if (!token) return null;
  return waqiStation(await getJson(`https://api.waqi.info/feed/geo:${lat};${lon}/?token=${encodeURIComponent(token)}`, signal), lat, lon);
}
// your own token goes straight to WAQI; otherwise a proxy that holds its owner's token (a private family copy) may answer
export async function fetchWaqiAny(profile, lat, lon, signal) {
  if (profile?.waqi) return fetchWaqi(profile.waqi, lat, lon, signal);
  if (!proxyBase(profile)) return null;
  const { body } = await proxyGet(profile, `/waqi/${lat.toFixed(2)},${lon.toFixed(2)}`, signal);
  return waqiStation(body, lat, lon);
}

/* ---------- fires: EFFIS burnt areas mapped in the last 7 days (Europe and the Mediterranean) ---------- */
// Namespace-aware: any prefix (or none) for GML 3.1/3.2 "pos". The request asks for urn:ogc:def:crs:EPSG::4326,
// whose axis order is latitude, longitude. Throws when features exist but no geometry could be read.
export function parseEffisPoints(xml) {
  const doc = new DOMParser().parseFromString(String(xml), 'text/xml');
  const root = doc.documentElement;
  if (doc.getElementsByTagName('parsererror').length || !root || !/FeatureCollection$/.test(root.localName)) throw new Error('olvashatatlan EFFIS válasz');
  const pts = [];
  for (const el of doc.getElementsByTagNameNS('*', 'pos')) {
    if (!/^http:\/\/www\.opengis\.net\/gml/.test(el.namespaceURI || '')) continue;
    const [a, b] = el.textContent.trim().split(/\s+/).map(Number);
    if (Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180) pts.push({ lat: a, lon: b });
  }
  const n = +root.getAttribute('numberOfFeatures');
  if (n > 0 && !pts.length) throw new Error('az EFFIS-válasz pontjai nem olvashatók');
  return pts;
}
export async function fetchFires(p, signal) {
  if (p.lat < 27 || p.lat > 72 || p.lon < -32 || p.lon > 45) return { none: true };
  const t0 = performance.now(), d = 0.5, e = 0.75;
  const bbox = `${p.lat - d},${p.lon - e},${p.lat + d},${p.lon + e},urn:ogc:def:crs:EPSG::4326`;
  const r = await fetch(`https://maps.effis.emergency.copernicus.eu/effis?service=WFS&request=GetFeature&version=1.1.0&typeName=modis.ba.point.week&maxFeatures=200&bbox=${bbox}`, { signal });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const xml = await r.text();
  // An empty result is still a FeatureCollection; anything else (error page, exception report) throws in the parser.
  const pts = parseEffisPoints(xml).map(x => ({ ...x, km: distKm(p.lat, p.lon, x.lat, x.lon) })).filter(x => x.km <= 50).sort((a, b) => a.km - b.km);
  return { count: pts.length, nearestKm: pts[0]?.km ?? null, ms: Math.round(performance.now() - t0) };
}

/* ---------- river flow: GloFAS model, next 7 days vs the last 10 years at this river cell ---------- */
// past days -> empirical daily percentiles; null when under 3 years of data
export function floodBase(past) {
  const s = past.filter(ok).sort((a, b) => a - b);
  if (s.length < 365 * 3) return null;
  const pct = f => s[Math.min(s.length - 1, Math.floor(f * s.length))];
  return { median: pct(0.5), p95: pct(0.95), p99: pct(0.99) };
}
export function floodVerdict(base, next) {
  const n = next.filter(ok);
  if (!base || !n.length) return null;
  const max = Math.max(...n);
  return { median: base.median, p95: base.p95, p99: base.p99, max, level: base.median < 5 ? 0 : max >= base.p99 ? 2 : max >= base.p95 ? 1 : 0 };
}
export function floodLevel(times, q, todayStr) {
  const past = [], next = [];
  times.forEach((t, k) => (t < todayStr ? past : next).push(q[k]));
  return floodVerdict(floodBase(past), next);
}// The 10-year distribution changes slowly: keep it for 7 days per place, fetch only the 8-day forecast each time.
const FLOOD_TTL = 7 * 864e5, MARINE_TTL = 30 * 864e5;
const placeKey = p => `${(+p.lat).toFixed(2)},${(+p.lon).toFixed(2)}`;
function cacheGet(k, ttl) { try { const c = JSON.parse(localStorage.getItem(k) || 'null'); return c && Date.now() - c.t < ttl ? c : null; } catch { return null; } }
function cacheSet(k, v) { try { localStorage.setItem(k, JSON.stringify({ ...v, t: Date.now() })); } catch {} }
export async function fetchFlood(p, signal) {
  const t0 = performance.now(), day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  const key = 'lt_flood_' + placeKey(p);
  let base = cacheGet(key, FLOOD_TTL);
  const j = await getJson(`https://flood-api.open-meteo.com/v1/flood?latitude=${p.lat}&longitude=${p.lon}&daily=river_discharge&forecast_days=8`, signal);
  // the stored percentiles must belong to the same model cell as this forecast; otherwise fetch them again
  if (base && !base.none && (Math.abs(base.lat - j.latitude) > 1e-3 || Math.abs(base.lon - j.longitude) > 1e-3)) base = null;
  if (!base) {
    const h = await getJson(`https://flood-api.open-meteo.com/v1/flood?latitude=${p.lat}&longitude=${p.lon}&daily=river_discharge&start_date=${day(-3650)}&end_date=${day(-1)}`, signal);
    const b = floodBase(h.daily?.river_discharge || []);
    base = b ? { ...b, lat: h.latitude, lon: h.longitude } : { none: true };
    cacheSet(key, base);
  }
  if (base.none) return { none: true };
  const v = floodVerdict(base, j.daily?.river_discharge || []);
  if (!v) return { none: true };
  return { ...v, cellKm: distKm(p.lat, p.lon, base.lat, base.lon), ms: Math.round(performance.now() - t0) };
}

/* ---------- sea: waves and water temperature, only for coastal places ---------- */
export async function fetchMarine(p, signal) {
  const t0 = performance.now(), key = 'lt_inland_' + placeKey(p);
  if (cacheGet(key, MARINE_TTL)) return null;   // known inland: skip the request
  const j = await getJson(`https://marine-api.open-meteo.com/v1/marine?latitude=${p.lat}&longitude=${p.lon}&hourly=wave_height,wave_period,sea_surface_temperature&past_days=1&forecast_days=3&timezone=auto`, signal);
  const has = (j.hourly?.wave_height || []).some(ok);
  if (!has || distKm(p.lat, p.lon, j.latitude, j.longitude) > 20) { cacheSet(key, {}); return null; }   // inland: no sea tiles
  return { kind: 'model', source: 'Tenger (Open-Meteo Marine)', ms: Math.round(performance.now() - t0), offset: j.utc_offset_seconds, tz: j.timezone,
    hourly: { ...j.hourly, time: wallClock(j.hourly.time, j.utc_offset_seconds, j.timezone) }, units: j.hourly_units };
}

/* ---------- earthquakes: USGS, past 24 h ---------- */
export function nearQuakes(geo, lat, lon) {
  return (geo?.features || []).map(f => {
    const [lo, la] = f.geometry.coordinates;
    return { mag: f.properties.mag, place: f.properties.place, time: f.properties.time, km: distKm(lat, lon, la, lo) };
  }).filter(q => (q.mag >= 4.5 && q.km <= 300) || (q.mag >= 3 && q.km <= 100)).sort((a, b) => b.mag - a.mag);
}
export async function fetchQuakes(p, signal) {
  const t0 = performance.now();
  const list = nearQuakes(await getJson('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson', signal), p.lat, p.lon);
  return { list, ms: Math.round(performance.now() - t0) };
}
