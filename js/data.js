// Loads every source for a place in parallel; each source fails on its own.
// The screen is drawn as soon as the two models arrive (onPartial) and again when everything is in.
// The last complete load of a few places is kept on the device, for offline use.
import { fetchAir, fetchWeather, fetchBaseline } from './sources/openmeteo.js';
import { fetchSensors } from './sources/sensorcommunity.js';
import { proxyBase, fetchProxyHealth } from './proxy.js';
import { fetchOfficial, fetchWarnings, fetchHuUv, regionOf } from './sources/official.js';
import { fetchQuakes, fetchFlood, fetchMarine, fetchFires } from './sources/extra.js';

const TTL = 10 * 60 * 1000, SOURCE_TIMEOUT = 15000, KEEP_OFFLINE = 4, OFFLINE_MAX_AGE = 3 * 864e5;
const key = p => `lt_data_${p.lat.toFixed(3)}_${p.lon.toFixed(3)}`;
const lastKey = p => `lt_last_${p.lat.toFixed(3)}_${p.lon.toFixed(3)}`;

function jobsFor(p, profile) {
  const jobs = [
    ['air', 'CAMS légminőség-modell', fetchAir],
    ['wx', 'Időjárás-modell', fetchWeather],
    ['sc', 'Sensor.Community szenzorok', fetchSensors],
    ['base', 'CAMS archívum (szokásos érték, 5 év)', fetchBaseline],
    ['off', 'Hivatalos mérőállomás', (q, s) => fetchOfficial(q, s, profile)],
    ['quake', 'USGS földrengések (24 óra)', fetchQuakes],
    ['flood', 'GloFAS folyóvízhozam-modell', fetchFlood],
    ['sea', 'Tenger: hullám, vízhőmérséklet', fetchMarine],
    ['fire', 'EFFIS leégett területek (7 nap)', fetchFires]
  ];
  if (proxyBase(profile)) {
    jobs.push(['proxy', 'Proxy (Cloudflare Worker)', (_, s) => fetchProxyHealth(profile, s)]);
    jobs.push(['warn', 'Meteoalarm figyelmeztetések', async (q, s) => fetchWarnings(profile, await regionOf(q.lat, q.lon, profile), q.lat, q.lon, s)]);
    if (p.lat > 45.7 && p.lat < 48.6 && p.lon > 16.1 && p.lon < 22.95)   // Hungary's box; the job checks the country itself
      jobs.push(['uvhu', 'HungaroMet UV-előrejelzés', async (q, s) => fetchHuUv(profile, await regionOf(q.lat, q.lon, profile), s)]);
  }
  return jobs;
}

// one slow source (e.g. a station feed taking 30 s) must not hold the screen
const capped = signal => (AbortSignal.any && AbortSignal.timeout) ? AbortSignal.any([signal, AbortSignal.timeout(SOURCE_TIMEOUT)].filter(Boolean)) : signal;

function snapshotOf(jobs, settled, fetchedAt) {
  const out = { fetchedAt, status: [] };
  jobs.forEach(([id, name], i) => {
    const r = settled[i];
    out[id] = r?.status === 'fulfilled' ? r.value : null;
    out.status.push(!r ? { id, name, ok: false, pending: true }
      : { id, name, ok: r.status === 'fulfilled', ms: r.value?.ms,
        error: r.reason?.name === 'TimeoutError' ? `nem válaszolt ${SOURCE_TIMEOUT / 1000} mp alatt` : r.reason?.message });
  });
  return out;
}

function keepForOffline(p, out) {
  try {
    // WAQI data is for live display only (its terms do not allow storing it): leave it out of the long-lived copy
    const keep = out.off?.source === 'WAQI' ? { ...out, off: null } : out;
    localStorage.setItem(lastKey(p), JSON.stringify(keep));
    const idx = JSON.parse(localStorage.getItem('lt_last_index') || '[]').filter(k => k !== lastKey(p));
    idx.unshift(lastKey(p));
    for (const k of idx.splice(KEEP_OFFLINE)) localStorage.removeItem(k);
    localStorage.setItem('lt_last_index', JSON.stringify(idx));
  } catch { /* quota: offline copy is optional */ }
}
export function offlineCopy(p) {
  try {
    const c = JSON.parse(localStorage.getItem(lastKey(p)) || 'null');
    if (!c) return null;
    if (Date.now() - c.fetchedAt > OFFLINE_MAX_AGE) { localStorage.removeItem(lastKey(p)); return null; }   // too old to act on
    return { ...c, stale: true };
  } catch { return null; }
}

export async function loadPlace(p, { force = false, signal, profile, onPartial } = {}) {
  if (!force) {
    try {
      const c = JSON.parse(sessionStorage.getItem(key(p)) || 'null');
      if (c && Date.now() - c.fetchedAt < TTL) return { ...c, cached: true };
    } catch { /* ignore */ }
  }
  const jobs = jobsFor(p, profile), settled = [], t0 = Date.now();
  let partialSent = false;
  const iAir = jobs.findIndex(j => j[0] === 'air'), iWx = jobs.findIndex(j => j[0] === 'wx');
  await Promise.all(jobs.map(([, , fn], i) => Promise.resolve().then(() => fn(p, capped(signal))).then(
    value => { settled[i] = { status: 'fulfilled', value }; },
    reason => { settled[i] = { status: 'rejected', reason }; }
  ).then(() => {
    // first draw: both models are in and other sources are still coming
    if (onPartial && !partialSent && settled[iAir] && settled[iWx] && settled.filter(Boolean).length < jobs.length && !signal?.aborted) {
      partialSent = true;
      onPartial(snapshotOf(jobs, settled, t0));
    }
  })));
  if (signal?.aborted) throw new DOMException('aborted', 'AbortError');   // never cache a half-cancelled load
  const out = snapshotOf(jobs, settled, Date.now());
  if (!out.air) {   // no model data (offline or outage): fall back to the last good copy on this device
    const last = offlineCopy(p);
    if (last) return last;
  } else keepForOffline(p, out);
  // WAQI terms: no cached copies, so a load that holds WAQI data is not kept even for the 10-minute session cache
  if (out.off?.source !== 'WAQI') try { sessionStorage.setItem(key(p), JSON.stringify(out)); } catch { /* quota: skip cache */ }
  return out;
}
