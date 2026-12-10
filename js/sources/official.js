// Official sources: nearest reference station (HungaroMet via proxy, ARSO, ARPA Lombardia)
// and Meteoalarm weather warnings (via proxy). Pure helpers are exported for the tests.
import { proxyGet, proxyBase } from '../proxy.js';
import { fetchUba, fetchWaqiAny } from './extra.js';   // circular on purpose: functions only, used after load

const ok = v => v != null && Number.isFinite(v);
const jsonOk = r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };
export const SHOW_KM = 40;      // show the nearest station up to this distance
export const CLOSE_KM = 10;     // close enough to stand in for "here"
export const FRESH_MIN = 180;   // values older than this do not count as "now"

export function distKm(a, b, c, d) {
  const R = 6371, r = Math.PI / 180, x = (c - a) * r, y = (d - b) * r;
  const h = Math.sin(x / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(y / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// local wall-clock time of a zone ("2026-12-07 22:00") → epoch ms
function tzOffsetMin(ms, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - ms) / 60000;
}
export function zonedToUtc(s, tz) {
  const [d, t = '00:00'] = String(s).replace('T', ' ').split(' ');
  const [Y, M, D] = d.split('-').map(Number), [h, mi] = t.split(':').map(Number);
  const guess = Date.UTC(Y, M - 1, D, h, mi);
  return guess - tzOffsetMin(guess - tzOffsetMin(guess, tz) * 60000, tz) * 60000;
}

/* ---------- where am I (region names for warning matching) ---------- */
const revPending = new Map();   // one lookup per place even when several sources ask at once
// shared between callers, so it runs on its own timeout rather than one caller's cancel signal
export function regionOf(lat, lon, profile) {
  const k = `lt_rev_${lat.toFixed(2)}_${lon.toFixed(2)}`;
  try { const c = JSON.parse(localStorage.getItem(k) || 'null'); if (c) return Promise.resolve(c); } catch { /* ignore */ }
  if (!revPending.has(k)) revPending.set(k, lookupRegion(k, lat, lon, profile, AbortSignal.timeout(15000)).finally(() => revPending.delete(k)));
  return revPending.get(k);
}
// Nominatim (local names + ISO 3166-2 codes) through the proxy, which keeps the whole app within Nominatim's
// 1 request/s policy and shares answers between users; cached here for good after a success.
// No fallback service: BigDataCloud's free API may only be used for the device's own GPS position.
async function lookupRegion(k, lat, lon, profile, signal) {
  const { body: out } = await proxyGet(profile, `/reverse/${lat.toFixed(2)},${lon.toFixed(2)}`, signal);
  if (!out?.cc) throw new Error('helymeghatározás: nincs országkód (tengeren?)');
  try { localStorage.setItem(k, JSON.stringify(out)); } catch { /* quota */ }
  return out;
}
/* ---------- Meteoalarm warnings ---------- */
export const METEOALARM = { HU: 'hungary', IT: 'italy', SI: 'slovenia', AT: 'austria', DE: 'germany', HR: 'croatia', SK: 'slovakia',
  CZ: 'czechia', PL: 'poland', RO: 'romania', RS: 'serbia', CH: 'switzerland', FR: 'france', ES: 'spain', PT: 'portugal', NL: 'netherlands',
  BE: 'belgium', LU: 'luxembourg', DK: 'denmark', SE: 'sweden', NO: 'norway', FI: 'finland', IE: 'ireland', GB: 'united-kingdom',
  GR: 'greece', BG: 'bulgaria', CY: 'cyprus', MT: 'malta', EE: 'estonia', LV: 'latvia', LT: 'lithuania', IS: 'iceland',
  ME: 'montenegro', MK: 'north-macedonia', BA: 'bosnia-herzegovina', MD: 'moldova', IL: 'israel', UA: 'ukraine' };
// Meteoalarm uses NUTS2 regions for Hungary; counties (ISO 3166-2) → NUTS2
const HU_NUTS2 = { BU: 'HU11', PE: 'HU12', FE: 'HU21', KE: 'HU21', VE: 'HU21', GS: 'HU22', VA: 'HU22', ZA: 'HU22', BA: 'HU23', SO: 'HU23', TO: 'HU23',
  BZ: 'HU31', HE: 'HU31', NO: 'HU31', HB: 'HU32', JN: 'HU32', SZ: 'HU32', BK: 'HU33', BE: 'HU33', CS: 'HU33' };
export const huNuts2 = iso => HU_NUTS2[String(iso || '').replace(/^HU-/, '')] || null;

const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/\b(bezirk|provincia|province|region|regione|megye|varmegye|district|stadt|di|e|and)\b/g, ' ').replace(/[^a-z]/g, '');

// which warnings cover this place: by code (Hungary) or by name (elsewhere); Slovenia: by compass region
export function matchWarnings(warnings, region, lat, lon) {
  if (!region) return [];
  const codes = new Set();
  if (region.cc === 'HU') for (const i of region.iso || []) { const n = huNuts2(i); if (n) codes.add(n); }
  const names = (region.names || []).map(norm).filter(s => s.length >= 3);
  const si = region.cc === 'SI' && ok(lat) ? siRegion(lat, lon) : null;
  return warnings.filter(w => (w.areas || []).some(a => {
    if (codes.size) return codes.has(a.code);          // Hungary: by region code only
    if (si) return norm(a.desc).includes(si);
    const d = norm(a.desc);
    return d.length >= 3 && names.some(n => n === d || (d.length >= 5 && n.includes(d)) || (n.length >= 5 && d.includes(n)));
  }));
}
// Slovenia's Meteoalarm areas are compass regions; a rough split of the country
export function siRegion(lat, lon) {
  const ns = lat >= 46.1 ? 'north' : 'south';
  if (lon < 14.3) return ns + 'west';
  if (lon > 15.0) return ns + 'east';
  return 'central';
}

export async function fetchWarnings(profile, region, lat, lon, signal) {
  const slug = METEOALARM[region?.cc];
  if (!slug) return { country: region?.cc || '', all: 0, here: [], none: true };
  const { body, ms } = await proxyGet(profile, `/meteoalarm/${slug}`, signal);
  const here = matchWarnings(body.warnings, region, lat, lon);
  const senders = [...new Set(here.map(w => w.sender).filter(Boolean))];   // the national service that issued each warning
  return { country: region.cc, all: body.count, here, senders, updated: body.updated, ms };
}

/* ---------- HungaroMet open data (odp.met.hu, via the proxy): zipped XML ---------- */
export async function unzipFirst(buf) {
  const v = new DataView(buf);
  if (v.getUint32(0, true) !== 0x04034b50) return new TextDecoder().decode(buf);   // not zipped
  const method = v.getUint16(8, true), size = v.getUint32(18, true), start = 30 + v.getUint16(26, true) + v.getUint16(28, true);
  let data = new Uint8Array(buf, start, size || buf.byteLength - start);
  if (method === 8) data = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  return new TextDecoder().decode(data);
}
async function odpLatest(profile, dir, signal) {
  const { body } = await proxyGet(profile, `/odp/${dir}`, signal, 'text');
  const files = [...body.matchAll(/href="([^"?/]+\.xml(?:\.zip)?)"/g)].map(m => m[1]).sort();
  if (!files.length) throw new Error('nincs fájl');
  const { body: buf } = await proxyGet(profile, `/odp/${dir}${files.at(-1)}`, signal, 'buffer');
  return unzipFirst(buf);
}

// UV index forecast for Hungary's 7 forecast regions
export const HU_UV_REGION = { HU11: 'Pest és Budapest', HU12: 'Pest és Budapest', HU21: 'Közép-Dunántúl', HU22: 'Nyugat-Dunántúl',
  HU23: 'Dél-Dunántúl', HU31: 'Észak-Magyarország', HU32: 'Észak-Alföld', HU33: 'Dél-Alföld' };
export function parseHuUv(xml, regionName) {
  const doc = parseXml(xml);
  return [...doc.querySelectorAll('forecast')].map(f => {
    const d = (f.querySelector('valid')?.getAttribute('date') || '').match(/(\d{4})\.(\d{2})\.(\d{2})/);
    const p = [...f.querySelectorAll('place')].find(x => x.getAttribute('name') === regionName);
    if (!d || !p) return null;
    const num = s => parseFloat(p.querySelector(s)?.textContent);
    return { date: `${d[1]}-${d[2]}-${d[3]}`, max: num('max'), avg: num('avg'), level: p.querySelector('maxlevel')?.textContent || '' };
  }).filter(x => x && ok(x.max));
}
export async function fetchHuUv(profile, region, signal) {
  if (region?.cc !== 'HU') return { none: true };
  const nuts = (region.iso || []).map(huNuts2).find(Boolean), name = HU_UV_REGION[nuts];
  if (!name) return { none: true };
  const t0 = performance.now();
  const days = parseHuUv(await odpLatest(profile, 'weather/uv_forecast/fuhS/xml/', signal), name);
  return { region: name, days, ms: Math.round(performance.now() - t0) };
}

/* ---------- stations ---------- */
const BOX = { HU: [45.7, 48.6, 16.1, 22.95], SI: [45.4, 46.9, 13.37, 16.6], LOM: [44.68, 46.64, 8.5, 11.43], BZ: [46.2, 47.1, 10.38, 12.48], DE: [47.2, 55.1, 5.8, 15.1] };
const inBox = (b, lat, lon) => lat >= b[0] && lat <= b[1] && lon >= b[2] && lon <= b[3];

export function nearest(list, lat, lon) {
  let best = null;
  for (const s of list) {
    if (!ok(s.lat) || !ok(s.lon)) continue;
    const d = distKm(lat, lon, s.lat, s.lon);
    if (!best || d < best.dist) best = { ...s, dist: d };
  }
  return best;
}

// HungaroMet map: one index colour per station (same colours as the EEA index)
// the colour ends up in a style attribute: only a plain #rrggbb value is ever accepted
export const safeColor = c => /^#[0-9a-f]{6}$/i.test(String(c || '').trim()) ? String(c).trim() : '';
export function hungarometStations(body) {
  return (body?.data || []).map(s => ({ name: s.stationName, lat: +s.latitude, lon: +s.longitude, color: safeColor(s.indexColor), elements: s.usedElements || [] }));
}
// an unreadable XML feed must fail loudly, not look like "no data"
export function parseXml(xml) {
  const doc = new DOMParser().parseFromString(String(xml), 'text/xml');
  if (doc.querySelector('parsererror') || !doc.documentElement) throw new Error('olvashatatlan XML válasz');
  return doc;
}
export const bandFromColor = (color, colors) => {
  const i = (colors || []).findIndex(c => c.toLowerCase() === String(color || '').toLowerCase());
  return i >= 0 ? i : null;
};

// ARSO hourly XML (Slovenia). CO comes in mg/m³.
const ARSO_MAP = { 'pm2.5': 'pm2_5', pm10: 'pm10', no2: 'nitrogen_dioxide', o3: 'ozone', so2: 'sulphur_dioxide', co: 'carbon_monoxide', benzen: 'benzene' };
export function parseArso(xml) {
  const doc = parseXml(xml);
  return [...doc.querySelectorAll('postaja')].map(p => {
    const t = zonedToUtc(p.querySelector('datum_do')?.textContent || '', 'Europe/Ljubljana');
    const values = {};
    for (const [tag, id] of Object.entries(ARSO_MAP)) {
      const el = [...p.children].find(c => c.tagName === tag);
      const v = parseFloat(el?.textContent);
      if (ok(v)) values[id] = { v: id === 'carbon_monoxide' ? v * 1000 : v, t, avg: '1h' };
    }
    return { name: p.querySelector('merilno_mesto')?.textContent || p.getAttribute('sifra'), lat: +p.getAttribute('wgs84_sirina'), lon: +p.getAttribute('wgs84_dolzina'), values };
  }).filter(s => Object.keys(s.values).length);
}

// ARPA Lombardia (Socrata): per pollutant, the nearest sensor with a valid value
const LOM_MAP = { 'Particelle sospese PM2.5': 'pm2_5', 'PM10 (SM2005)': 'pm10', 'PM10': 'pm10', 'Biossido di Azoto': 'nitrogen_dioxide', 'Ozono': 'ozone',
  'Biossido di Zolfo': 'sulphur_dioxide', 'Monossido di Carbonio': 'carbon_monoxide', 'Benzene': 'benzene' };
// a fresh value from a farther sensor beats a stale one next door
export function lombardiaPick(sensors, values, lat, lon, now = Date.now()) {
  const latest = new Map();
  for (const v of values) {
    const x = parseFloat(v.valore);
    if (!ok(x) || x <= -999) continue;
    const prev = latest.get(v.idsensore);
    if (!prev || v.data > prev.data) latest.set(v.idsensore, { data: v.data, x });
  }
  const best = {};
  for (const s of sensors) {
    const id = LOM_MAP[s.nometiposensore], l = latest.get(s.idsensore);
    if (!id || !l) continue;
    const d = distKm(lat, lon, +s.lat, +s.lng);
    const t = zonedToUtc(l.data, 'Europe/Rome'), fresh = now - t <= FRESH_MIN * 60000;
    const cur = best[id];
    if (cur && ((cur.fresh && !fresh) || (cur.fresh === fresh && cur.dist <= d))) continue;
    // ARPA PM: one "valore medio" a day stamped 00:00 (seen in the data 2026-12-08). The dataset metadata (nicp-bhqi,
    // CC0 1.0) does not state the averaging period, so it is treated as a daily mean, shown but never used as "now".
    const daily = id === 'pm10' || id === 'pm2_5';
    best[id] = { v: /mg/.test(s.unitamisura || '') ? l.x * 1000 : l.x, t, fresh, avg: daily ? '24h' : '1h', ...(daily ? { note: 'napi érték (az időszakot a portál nem adja meg)' } : {}), dist: d, station: s.nomestazione, lat: +s.lat, lon: +s.lng };
  }
  return best;
}

// UTM (WGS84 ellipsoid, northern hemisphere) → latitude/longitude
export function utmToLatLon(E, N, zone) {
  const a = 6378137, f = 1 / 298.257223563, k0 = 0.9996, e2 = f * (2 - f), ep2 = e2 / (1 - e2);
  const x = E - 500000, M = N / k0, mu = M / (a * (1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256));
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const p = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu)
    + (151 * e1 ** 3 / 96) * Math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);
  const C = ep2 * Math.cos(p) ** 2, T = Math.tan(p) ** 2, Nn = a / Math.sqrt(1 - e2 * Math.sin(p) ** 2);
  const Rr = a * (1 - e2) / (1 - e2 * Math.sin(p) ** 2) ** 1.5, D = x / (Nn * k0);
  const lat = p - (Nn * Math.tan(p) / Rr) * (D ** 2 / 2 - (5 + 3 * T + 10 * C - 4 * C ** 2 - 9 * ep2) * D ** 4 / 24
    + (61 + 90 * T + 298 * C + 45 * T ** 2 - 252 * ep2 - 3 * C ** 2) * D ** 6 / 720);
  const lon = (D - (1 + 2 * T + C) * D ** 3 / 6 + (5 - 2 * C + 28 * T - 3 * C ** 2 + 8 * ep2 + 24 * T ** 2) * D ** 5 / 120) / Math.cos(p);
  return { lat: lat * 180 / Math.PI, lon: (zone - 1) * 6 - 180 + 3 + lon * 180 / Math.PI };
}

// South Tyrol (APPA Bolzano): station list in UTM 32N; hourly series per station and pollutant; -1 = missing
const BZ_MAP = { 'PM2.5': 'pm2_5', PM10: 'pm10', NO2: 'nitrogen_dioxide', O3: 'ozone' };
export function bolzanoStations(geo) {
  return (geo?.features || []).filter(f => /\d/.test(f.properties.SCODE) && f.geometry?.coordinates?.[0] > 1000)
    .map(f => ({ code: f.properties.SCODE, name: f.properties.NAME_I || f.properties.NAME_D, ...utmToLatLon(f.geometry.coordinates[0], f.geometry.coordinates[1], 32) }));
}
export function bolzanoLatest(series) {
  for (let k = (series || []).length - 1; k >= 0; k--) {
    const x = series[k];
    if (ok(x.VALUE) && x.VALUE >= 0) return { v: x.VALUE, t: Date.parse(x.DATE), avg: '1h' };
  }
  return null;
}
async function bolzano(lat, lon, signal) {
  const B = 'https://dati.retecivica.bz.it/services/airquality/';
  const list = bolzanoStations(await fetch(B + 'stations', { signal }).then(jsonOk))
    .map(s => ({ ...s, dist: distKm(lat, lon, s.lat, s.lon) })).filter(s => s.dist <= SHOW_KM).sort((a, b) => a.dist - b.dist);
  if (!list.length) return null;
  const st = list[0], values = {};
  // nearest station first; a pollutant it does not measure comes from the next station (up to 3)
  for (const s of list.slice(0, 3)) {
    const missing = Object.entries(BZ_MAP).filter(([, id]) => !values[id]);
    if (!missing.length) break;
    await Promise.all(missing.map(async ([code, id]) => {
      try {
        const v = bolzanoLatest(await fetch(`${B}timeseries?station_code=${s.code}&meas_code=${encodeURIComponent(code)}&type=1`, { signal }).then(jsonOk));
        if (v && Date.now() - v.t <= FRESH_MIN * 60000) values[id] = { ...v, station: s === st ? '' : `${s.name}, ${s.dist.toFixed(0)} km` };
      } catch (e) { if (e.name === 'AbortError') throw e; }
    }));
  }
  return { source: 'APPA Bolzano', licence: 'Provincia autonoma di Bolzano – APPA (CC0)', name: st.name, dist: st.dist, lat: st.lat, lon: st.lon, values, band: null };
}

async function arso(lat, lon, signal) {
  const xml = await fetch('https://www.arso.gov.si/xml/zrak/ones_zrak_urni_podatki_zadnji.xml', { signal }).then(r => { if (!r.ok) throw new Error('ARSO HTTP ' + r.status); return r.text(); });
  const st = nearest(parseArso(xml), lat, lon);
  return st && { source: 'ARSO', licence: 'Vir: ARSO', name: st.name, dist: st.dist, lat: st.lat, lon: st.lon, values: st.values, band: null };
}

async function lombardia(lat, lon, signal) {
  const base = 'https://www.dati.lombardia.it/resource/';
  const w = encodeURIComponent(`storico='N' AND within_circle(location,${lat},${lon},${SHOW_KM * 1000})`);
  const sensors = (await fetch(`${base}ib47-atvt.json?$where=${w}&$limit=400`, { signal }).then(jsonOk))
    .filter(s => LOM_MAP[s.nometiposensore]);
  if (!sensors.length) return null;
  // nearest few sensors per pollutant only
  const per = {};
  for (const s of sensors) (per[LOM_MAP[s.nometiposensore]] ||= []).push({ ...s, d: distKm(lat, lon, +s.lat, +s.lng) });
  const ids = Object.values(per).flatMap(a => a.sort((x, y) => x.d - y.d).slice(0, 3)).map(s => s.idsensore);
  const since = new Date(Date.now() - 50 * 3600e3).toISOString().slice(0, 19);
  const w2 = encodeURIComponent(`idsensore in(${ids.map(i => `'${i}'`).join(',')}) AND data > '${since}' AND valore > -999`);
  const values = await fetch(`${base}nicp-bhqi.json?$where=${w2}&$order=data DESC&$limit=5000`, { signal }).then(jsonOk);
  const best = lombardiaPick(sensors, values, lat, lon);
  const ref = best.pm2_5 || best.pm10 || best.nitrogen_dioxide || Object.values(best)[0];
  if (!ref) return null;
  const vals = {};
  for (const [k, x] of Object.entries(best)) vals[k] = { v: x.v, t: x.t, avg: x.avg, station: x.station !== ref.station ? `${x.station}, ${x.dist.toFixed(0)} km` : '' };
  return { source: 'ARPA Lombardia', licence: 'Fonte: Regione Lombardia – dati ARPA Lombardia (CC0 1.0), feldolgozva', name: ref.station, dist: ref.dist, lat: ref.lat, lon: ref.lon, values: vals, band: null };
}

async function hungaromet(profile, lat, lon, signal) {
  const { body, age } = await proxyGet(profile, '/hungaromet/stations', signal);
  const st = nearest(hungarometStations(body), lat, lon);
  return st && { source: 'HungaroMet', licence: 'HungaroMet (engedélykérés folyamatban)', name: st.name, dist: st.dist, lat: st.lat, lon: st.lon,
    values: {}, color: st.color, colorTime: Date.now() - age * 1000, elements: st.elements };
}

// nearest official station across the networks that cover this point
export async function fetchOfficial(p, signal, profile) {
  const t0 = performance.now(), jobs = [];
  if (inBox(BOX.HU, p.lat, p.lon) && proxyBase(profile)) jobs.push(hungaromet(profile, p.lat, p.lon, signal));
  if (inBox(BOX.SI, p.lat, p.lon)) jobs.push(arso(p.lat, p.lon, signal));
  if (inBox(BOX.LOM, p.lat, p.lon)) jobs.push(lombardia(p.lat, p.lon, signal));
  if (inBox(BOX.BZ, p.lat, p.lon)) jobs.push(bolzano(p.lat, p.lon, signal));
  if (inBox(BOX.DE, p.lat, p.lon) && proxyBase(profile)) jobs.push(fetchUba(profile, p.lat, p.lon, signal));
  const res = await Promise.allSettled(jobs);
  let got = res.filter(r => r.status === 'fulfilled' && r.value).map(r => r.value).sort((a, b) => a.dist - b.dist);
  // WAQI only when no own-network station is close: with the user's own token, or through a proxy holding its owner's token
  if ((!got.length || got[0].dist > SHOW_KM) && (profile?.waqi || proxyBase(profile))) {
    try { const w = await fetchWaqiAny(profile, p.lat, p.lon, signal); if (w && Object.keys(w.values).length) got = [w, ...got].sort((a, b) => a.dist - b.dist); }
    catch (e) { if (profile?.waqi) res.push({ status: 'rejected', reason: e }); }   // a proxy without a token is not an error
  }
  if (!jobs.length && !got.length) return { none: true, ms: 0 };
  if (!got.length) {
    const err = res.find(r => r.status === 'rejected');
    if (err) throw err.reason;
    return { none: true, ms: Math.round(performance.now() - t0) };
  }
  const st = got[0];
  return st.dist <= SHOW_KM ? { ...st, ms: Math.round(performance.now() - t0) } : { none: true, far: { name: st.name, dist: st.dist, source: st.source }, ms: Math.round(performance.now() - t0) };
}
