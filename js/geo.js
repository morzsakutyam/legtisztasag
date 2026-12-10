// Geocoding: Open-Meteo (places, population-ranked) + Photon (addresses, OSM).
// Both are free, keyless and CORS-enabled. Requests are user-triggered only.
const PREFERRED = ['HU', 'AT', 'IT', 'SI', 'SK', 'HR', 'DE', 'CZ', 'RO', 'RS'];
const STREET_TYPES = /^(utca|út|ut|tér|ter|köz|koz|körút|korut|sor|sétány|via|viale|piazza|strasse|straße|gasse|platz|ulica|cesta)$/i;
const ADDRESS_HINT =/\d|,|\b(utca|út|tér|köz|körút|via|piazza|strasse|straße|gasse|platz|ulica|cesta|street|road)\b/i;

function km(a, b) {
  const R = 6371, d = Math.PI / 180;
  const x = (b.lon - a.lon) * d * Math.cos(((a.lat + b.lat) / 2) * d), y = (b.lat - a.lat) * d;
  return Math.sqrt(x * x + y * y) * R;
}

// Open-Meteo matches names only in the requested language ("Wien" is "Bécs" in Hungarian),
// so ask in the languages of the places we travel to and merge.
const LANGS = ['hu', 'de', 'it', 'en'];
// one slow geocoder must not hold the search: each request gets its own time limit
const within = (signal, ms) => (AbortSignal.any && AbortSignal.timeout) ? AbortSignal.any([signal, AbortSignal.timeout(ms)].filter(Boolean)) : signal;
const getJson = (u, signal, ms) => fetch(u, { signal: within(signal, ms) }).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
const OM_MS = 8000, PH_MS = 4000;
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// country names always in Hungarian ("Ungheria", "Hungary" → "Magyarország")
let HU_REGION = null;
try { HU_REGION = new Intl.DisplayNames(['hu'], { type: 'region' }); } catch { /* old browser: keep the provider's name */ }
const countryHu = (cc, fallback) => { try { return (cc && HU_REGION?.of(cc)) || fallback; } catch { return fallback; } };

// each language's answer is passed on as soon as it arrives (onPart), so a slow one never holds the list
async function openMeteo(q, signal, onPart) {
  const item = (g, lang) => {
    const cc = (g.country_code || '').toUpperCase();
    return {
      name: g.name,
      label: [g.admin2, g.admin1, countryHu(cc, g.country)].filter((v, i, a) => v && a.indexOf(v) === i && v !== g.name).join(', '),
      lat: g.latitude, lon: g.longitude, cc, tz: g.timezone, src: 'Open-Meteo',
      score: Math.log10((g.population || 0) + 10) + (PREFERRED.includes(cc) ? 1.5 : 0)
        + (norm(g.name) === norm(q) ? 1 : 0) + (lang === 'hu' ? 0.5 : lang === 'en' ? 0.1 : 0)
    };
  };
  const all = await Promise.allSettled(LANGS.map(lang =>
    getJson(`https://geocoding-api.open-meteo.com/v1/search?count=8&format=json&language=${lang}&name=${encodeURIComponent(q)}`, signal, OM_MS)
      .then(r => { const list = (r.results || []).map(g => item(g, lang)); onPart?.(list); return list; })));
  if (all.every(x => x.status === 'rejected')) throw new Error('offline');
  return all.flatMap(x => x.status === 'fulfilled' ? x.value : []);
}

const PHOTON_TYPE = { city: 6, town: 4.5, village: 3, suburb: 3, hamlet: 1.5, locality: 1.5 };

function photonItem(f) {
  const p = f.properties, [lon, lat] = f.geometry.coordinates;
  const street = [p.street, p.housenumber].filter(Boolean).join(' ');
  const name = p.name || street || p.city || p.county || '?';
  const label = [street !== name ? street : '', p.postcode, p.city !== name ? p.city : '', p.county, countryHu((p.countrycode || '').toUpperCase(), p.country)]
    .filter(Boolean).join(', ');
  return { name, label, lat, lon, cc: (p.countrycode || '').toUpperCase(), tz: null, src: 'OSM/Photon' };
}

async function photon(q, signal, near, forceAddr = false) {
  const bias = near ? `&lat=${near.lat}&lon=${near.lon}&zoom=13&location_bias_scale=0.1` : '';
  const u = `https://photon.komoot.io/api/?limit=${ADDRESS_HINT.test(q) ? 20 : 8}&q=${encodeURIComponent(q)}${bias}`;
  const r = await getJson(u, signal, PH_MS);
  const addr = forceAddr || ADDRESS_HINT.test(q);
  const tokens = near ? [norm(near.word)] : norm(q).split(/[\s,]+/).filter(t => t.length >= 4);
  return (r.features || []).map(f => {
    const it = photonItem(f), v = f.properties.osm_value, k = f.properties.osm_key;
    const isAddr = k === 'highway' || k === 'building' || f.properties.type === 'house' || f.properties.type === 'street';
    it.score = (PHOTON_TYPE[v] ?? (isAddr ? 2 : 1)) + (addr && isAddr ? 5 : 0)
      + (PREFERRED.includes(it.cc) ? 1.5 : 0) + (norm(it.name) === norm(q) ? 1 : 0);
    if (k === 'waterway' || k === 'natural') it.score -= 2;
    // "street + town": reward results whose town/area matches the other words typed
    const hay = norm(it.label + ' ' + (f.properties.city || '') + ' ' + (f.properties.district || ''));
    if (addr) it.score += tokens.filter(t => !norm(it.name).includes(t) && hay.includes(t)).length * 2;
    if (near && km(near, it) < 8) it.score += 2;
    if (near && norm(f.properties.city) === norm(near.word)) it.score += 4; // really in the named town
    return it;
  });
}

// For "street + town" queries: find the town (last or first word) to search near it. Both words are tried at once.
async function townAt(w, signal) {
  const r = await getJson(`https://geocoding-api.open-meteo.com/v1/search?count=1&format=json&language=hu&name=${encodeURIComponent(w)}`, signal, OM_MS).catch(() => ({}));
  const g = r.results && r.results[0];
  if (g && norm(g.name) === norm(w)) return { lat: g.latitude, lon: g.longitude, word: w };
  // small towns (e.g. Putnok) are missing from Open-Meteo: ask OSM for a settlement
  const p = await getJson(`https://photon.komoot.io/api/?limit=3&osm_tag=place&q=${encodeURIComponent(w)}`, signal, PH_MS).catch(() => ({}));
  const f = (p.features || []).find(f => norm(f.properties.name) === norm(w) && PHOTON_TYPE[f.properties.osm_value]);
  return f ? { lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], word: w } : null;
}
async function townIn(q, signal) {
  const words = q.split(/[\s,]+/).filter(w => w.length >= 3 && !/\d/.test(w));
  const cand = [...new Set([words.at(-1), words[0]].filter(Boolean))];
  const found = await Promise.all(cand.map(w => townAt(w, signal)));
  return found.find(Boolean) || null;
}

const SEARCH_MS = 12000;   // the whole search, whatever the providers do
function merge(list) {
  const out = [];
  for (const c of [...list].sort((a, b) => b.score - a.score)) if (!out.some(o => km(o, c) < 1.5)) out.push(c);
  return out.slice(0, 12);
}
// onPartial(list): called with the results so far whenever a provider answers; the promise gives the final list
export async function search(q, signal, onPartial) {
  const sig = within(signal, SEARCH_MS);
  const addr = ADDRESS_HINT.test(q) && q.trim().includes(' ');
  const sofar = [];
  const part = list => { if (!list.length || !onPartial || sig?.aborted) return; sofar.push(...list); onPartial(merge(sofar)); };
  // the plain searches start at once; the town lookup for addresses runs beside them
  const omP = openMeteo(q, sig, part), phP = photon(q, sig, null).then(l => { part(l); return l; }), nearP = addr ? townIn(q, sig) : Promise.resolve(null);
  const [om, ph0, nearR] = await Promise.allSettled([omP, phP, nearP]);
  const near = nearR.status === 'fulfilled' ? nearR.value : null;
  const ph = { status: ph0.status, value: ph0.status === 'fulfilled' ? ph0.value : [] };
  if (near) {
    // OSM naming varies ("Kossuth Lajos utca" vs "Kossuth út"): search near the town, also with the main word + town only
    const main = q.split(/[\s,]+/).filter(w => w !== near.word && !STREET_TYPES.test(w) && !/^\d/.test(w))
      .sort((a, b) => b.length - a.length)[0];
    const num = (q.match(/\b\d+[a-z]?\b/i) || [''])[0];
    const tries = [q, ...(main ? [`${main} ${num} ${near.word}`.replace(/\s+/g, ' '), `${main} ${near.word}`] : [])];
    const extra = await Promise.allSettled([...new Set(tries)].map((t, k) => photon(t, sig, near, k > 0)));
    for (const x of extra) if (x.status === 'fulfilled') { ph.value.push(...x.value); ph.status = 'fulfilled'; }
  }
  if (om.status === 'rejected' && ph.status === 'rejected') throw signal?.aborted ? new DOMException('aborted', 'AbortError') : new Error('offline');
  return merge([...(om.value || []), ...ph.value]);
}
export async function reverse(lat, lon) {
  try {
    const r = await getJson(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lon}`, null, PH_MS);
    const f = r.features && r.features[0];
    if (f) { const it = photonItem(f); it.lat = lat; it.lon = lon; return it; }
  } catch { /* fall through */ }
  return { name: `${lat.toFixed(3)}, ${lon.toFixed(3)}`, label: 'GPS', lat, lon, cc: '', tz: null, src: 'GPS' };
}
