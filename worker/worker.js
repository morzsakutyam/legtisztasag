// Légtisztaság proxy — a Cloudflare Worker (free plan).
// Fetches sources a web page cannot call directly (no CORS, zipped files), caches them,
// and limits requests per visitor, so one shared family link stays within free limits.
// No personal data is stored or logged. Paste this whole file into the Worker editor.
//
// Optional settings (Worker → Settings → Variables):
//   ALLOWED_ORIGINS  comma-separated sites allowed to use the proxy, e.g. https://yourname.github.io
//                    (localhost:8791 is always allowed for development)
//   OLM              "on" to enable the HungaroMet air-quality map (licence pending: family use only;
//                    keep it off in a public deployment until HungaroMet agrees)
//   APP_PATH         private address of the family copy of the app on this Worker, e.g. /f-k3x9q2w7
//                    (choose a random one; it is never shown anywhere). Needs APP_SOURCE too.
//   APP_SOURCE       where the public app files are served, e.g. https://yourname.github.io/legtisztasag
//                    The Worker serves those files under APP_PATH and answers js/config.js itself with
//                    this proxy's address, so the public code never contains it.
//   WAQI_TOKEN       (type: Secret) your own free World Air Quality Index token. Enables /waqi/<lat>,<lon>:
//                    the nearest WAQI station, fetched live and never stored (WAQI terms). The token never
//                    leaves the Worker. Leave it unset in a public deployment: everyone would use your token.
// Optional binding: a KV namespace bound as CACHE (shared cache across Cloudflare locations).

const VERSION = '2026.12.11';
const MAX_BYTES = 8 * 1024 * 1024;                       // largest upstream body accepted (feeds are ≤ 1 MB)
const DEV_ORIGINS = ['http://localhost:8791', 'http://127.0.0.1:8791'];
const RATE = { max: 120, windowMs: 10 * 60 * 1000 };   // per visitor IP, best effort
const mem = new Map();                                   // per-isolate cache: key → {exp, body, type}
const hits = new Map();                                  // per-isolate rate counters: ip → {n, reset}
const ROUTES = [
  { // official weather warnings, any Meteoalarm country feed (e.g. hungary, italy, slovenia, austria)
    re: /^\/meteoalarm\/([a-z-]{3,30})$/, ttl: 900,
    upstream: m => `https://feeds.meteoalarm.org/api/v1/warnings/feeds-${m[1]}`,
    transform: compactWarnings,
    licence: 'Meteoalarm / EUMETNET — attribution required'
  },
  { // HungaroMet air-quality stations: index colour per station (licence pending → env.OLM)
    re: /^\/hungaromet\/stations$/, ttl: 600, gate: 'OLM',
    upstream: () => 'https://legszennyezettseg.met.hu/api/terkep',
    licence: 'HungaroMet — permission requested; family use only until granted'
  },
  { // HungaroMet open data (warnings, UV forecast, lightning, observations): raw files, unzipped in the app
    re: /^\/odp\/((?:weather|climate)\/[A-Za-z0-9_.\/-]{0,200})$/, ttl: 600,
    upstream: m => `https://odp.met.hu/${m[1]}`,
    licence: 'HungaroMet ODP — attribution, no modification'
  },
  { // German Federal Environment Agency: active stations only, [code, name, lat, lon] (0.5 MB → ~60 kB)
    re: /^\/uba\/stations$/, ttl: 86400,
    upstream: () => `${UBA}stations/json?lang=en&index=code`,
    transform: compactUbaStations,
    licence: 'Umweltbundesamt — source attribution required'
  },
  { // UBA hourly values of one station, yesterday to tomorrow (JSON times are fixed CET, UTC+1, all year)
    re: /^\/uba\/airquality\/(DE[A-Z]{2}\d{3})$/, ttl: 900,
    upstream: m => `${UBA}airquality/json?date_from=${ymd(-1)}&time_from=1&date_to=${ymd(1)}&time_to=24&station=${m[1]}&lang=en&index=code`,
    licence: 'Umweltbundesamt — source attribution required'
  },
  { // region for the warnings: Nominatim reverse, coordinates rounded to 2 decimals (~1 km) so places share answers
    re: /^\/reverse\/(-?\d{1,2}\.\d{2}),(-?\d{1,3}\.\d{2})$/, ttl: 30 * 86400,
    upstream: m => `${NOMINATIM}?format=jsonv2&zoom=10&accept-language=hu&lat=${m[1]}&lon=${m[2]}`,
    before: () => nominatimSlot(),
    transform: compactReverse,
    licence: '© OpenStreetMap contributors (ODbL) / Nominatim'
  },
  { // nearest WAQI station with the owner's secret token (env.WAQI_TOKEN); live only, never cached (WAQI terms)
    re: /^\/waqi\/(-?\d{1,2}\.\d{2}),(-?\d{1,3}\.\d{2})$/, ttl: 0, needs: 'WAQI_TOKEN', noStore: true, secret: true,
    upstream: (m, env) => `https://api.waqi.info/feed/geo:${m[1]};${m[2]}/?token=${encodeURIComponent(env.WAQI_TOKEN)}`,
    licence: 'World Air Quality Index Project and the original networks — live display only, attribution required'
  }
];
const UBA = 'https://luftdaten.umweltbundesamt.de/api/air-data/v4/';
// Nominatim reverse geocoding for the warning region. All app users go through here, so the 1 request/s
// policy is enforced in one place (per isolate; at family scale one isolate serves everything) and answers
// are shared for 30 days per ~1 km cell. The endpoint can be changed here without a new app version.
const NOMINATIM = 'https://nominatim.openstreetmap.org/reverse';
let nominatimNext = 0;
async function nominatimSlot() {
  const now = Date.now(), wait = Math.max(0, nominatimNext - now);
  nominatimNext = Math.max(now, nominatimNext) + 1100;
  if (wait > 8000) throw new Error('reverse geocoding busy, try again shortly');
  if (wait) await new Promise(r => setTimeout(r, wait));
}
function compactReverse(buf) {
  const a = JSON.parse(new TextDecoder().decode(buf)).address || {};
  const out = { cc: (a.country_code || '').toUpperCase(), iso: [a['ISO3166-2-lvl6'], a['ISO3166-2-lvl4']].filter(Boolean),
    names: [a.city, a.town, a.village, a.municipality, a.county, a.state_district, a.state, a.region].filter(Boolean) };
  return { body: new TextEncoder().encode(JSON.stringify(out)).buffer, type: 'application/json; charset=utf-8' };
}
// read an upstream body but stop as soon as it passes the limit (Content-Length may be missing or wrong)
async function readCapped(res, limit) {
  const reader = res.body.getReader(), parts = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.byteLength;
    if (n > limit) { await reader.cancel(); throw new Error('upstream response too large'); }
    parts.push(value);
  }
  const out = new Uint8Array(n); let o = 0;
  for (const p of parts) { out.set(p, o); o += p.byteLength; }
  return out.buffer;
}
function ymd(days) { return new Date(Date.now() + days * 864e5).toISOString().slice(0, 10); }

function compactUbaStations(buf) {
const j = JSON.parse(new TextDecoder().decode(buf));
// open stations only: no end date, and not a closed station without one (UBA prefixes those "z", e.g. "zDDR_…")
const out = Object.values(j.data || {}).filter(v => !v[6] && !/^z/i.test(v[2] || '')).map(v => [v[1], v[2], +v[8], +v[7]]);
return { body: new TextEncoder().encode(JSON.stringify({ count: out.length, stations: out })).buffer, type: 'application/json; charset=utf-8' };
}

// Meteoalarm feeds are 0.4–0.5 MB with expired and "green" (no warning) items in two languages.
// Keep only active yellow/orange/red warnings, one language each (Hungarian, else English).
function compactWarnings(buf) {
const feed = JSON.parse(new TextDecoder().decode(buf));
const now = Date.now(), out = [];
for (const w of feed.warnings || []) {
const infos = w.alert?.info || [];
const info = infos.find(i => /^hu/i.test(i.language)) || infos.find(i => /^en/i.test(i.language)) || infos[0];
if (!info || Date.parse(info.expires) < now) continue;
const p = k => (info.parameter || []).find(x => x.valueName === k)?.value || '';
const level = parseInt(p('awareness_level'), 10) || 0;
if (level < 2) continue;
out.push({ event: info.event, level, color: (p('awareness_level').split(';')[1] || '').trim(), type: (p('awareness_type').split(';')[1] || '').trim(),
onset: info.onset, expires: info.expires, headline: info.headline, description: info.description, instruction: info.instruction || '',
lang: info.language, sender: info.senderName || w.alert?.sender || '', areas: (info.area || []).map(a => ({ desc: a.areaDesc, code: (a.geocode || []).map(g => g.value).filter(Boolean)[0] || '' })) });
}
const body = new TextEncoder().encode(JSON.stringify({ updated: new Date(now).toISOString(), count: out.length, warnings: out }));
return { body: body.buffer, type: 'application/json; charset=utf-8' };
}

// The family copy of the app: public files from APP_SOURCE, with config.js pointing at this Worker.
function appBase(env) {
  const p = String(env.APP_PATH || '').trim().replace(/\/+$/, '');
  return env.APP_SOURCE && /^\/[A-Za-z0-9_-]{6,64}$/.test(p) ? p : null;
}
async function serveApp(url, base, env) {
  if (url.pathname === base) return Response.redirect(url.origin + base + '/', 301);
  const rest = url.pathname.slice(base.length + 1);
  const extra = { 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'Cache-Control': 'no-cache' };
  if (rest === 'js/config.js') {
    return new Response(`export const DEFAULT_PROXY = '${url.origin}';\n`, { headers: { ...extra, 'Content-Type': 'text/javascript; charset=utf-8' } });
  }
  if (!/^[A-Za-z0-9_.\/-]{0,200}$/.test(rest)) return new Response('not found', { status: 404, headers: extra });
  const src = String(env.APP_SOURCE).replace(/\/+$/, '') + '/' + (rest || 'index.html');
  // only good answers are kept at the edge; a 404 while GitHub Pages is still publishing must not stick
  const up = await fetch(src, { cf: { cacheTtlByStatus: { '200-299': 300, '300-599': 0 }, cacheEverything: true }, signal: AbortSignal.timeout(15000) });
  const h = new Headers();
  for (const k of ['Content-Type', 'ETag', 'Last-Modified']) if (up.headers.get(k)) h.set(k, up.headers.get(k));
  for (const [k, v] of Object.entries(extra)) h.set(k, v);
  return new Response(up.body, { status: up.status, headers: h });
}

function corsHeaders(origin, env, self) {
  const allowed = [...DEV_ORIGINS, self, ...String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean)];
  if (!origin) return { ok: true, h: {} };                       // direct visit / curl
  if (!allowed.includes(origin)) return { ok: false, h: {} };
  return { ok: true, h: { 'Access-Control-Allow-Origin': origin, 'Vary': 'Origin', 'Access-Control-Expose-Headers': 'X-Cache, X-Upstream-Age' } };
}

function json(obj, status, extra = {}) {
  return new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...extra } });
}

function rateLimited(ip, now = Date.now()) {
  let r = hits.get(ip);
  if (!r || now > r.reset) { r = { n: 0, reset: now + RATE.windowMs }; hits.set(ip, r); }
  r.n++;
  if (hits.size > 5000) for (const [k, v] of hits) if (now > v.reset) hits.delete(k);
  return r.n > RATE.max;
}

async function cached(key, ttl, env, load) {
  const now = Date.now();
  const m = mem.get(key);
  if (m && m.exp > now) return { ...m, how: 'HIT-MEM' };
  if (env.CACHE) {
    const kv = await env.CACHE.getWithMetadata(key, 'arrayBuffer');
    if (kv.value && kv.metadata?.exp > now) {
      const e = { body: kv.value, type: kv.metadata.type, at: kv.metadata.at, exp: kv.metadata.exp };
      mem.set(key, e);
      return { ...e, how: 'HIT-KV' };
    }
  }
  const fresh = await load();
  const e = { ...fresh, at: now, exp: now + ttl * 1000 };
  mem.set(key, e);
  if (mem.size > 300) mem.delete(mem.keys().next().value);
  if (env.CACHE) {   // a full KV quota must never break a request
    try { await env.CACHE.put(key, fresh.body, { expirationTtl: Math.max(60, ttl * 2), metadata: { type: fresh.type, at: now, exp: e.exp } }); } catch { /* quota or outage */ }
  }
  return { ...e, how: 'MISS' };
}

export default {
  async fetch(request, env = {}) {
    const url = new URL(request.url);
    const base = appBase(env);
    if (base && request.method === 'GET' && (url.pathname === base || url.pathname.startsWith(base + '/'))) {
      try { return await serveApp(url, base, env); }
      catch { return new Response('the app files could not be loaded, try again shortly', { status: 502 }); }
    }
    // same-origin GETs (the family copy served above) carry no Origin header; browsers mark them instead
    const origin = request.headers.get('Origin') || (request.headers.get('Sec-Fetch-Site') === 'same-origin' ? url.origin : null);
    const cors = corsHeaders(origin, env, url.origin);
    if (!cors.ok) return json({ error: 'origin not allowed' }, 403);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors.h, 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Max-Age': '86400' } });
    if (request.method !== 'GET') return json({ error: 'GET only' }, 405, cors.h);

    if (url.pathname === '/' || url.pathname === '/health') {
      return json({ ok: true, name: 'Légtisztaság proxy', version: VERSION, kv: !!env.CACHE,
        routes: ROUTES.map(r => ({ path: r.re.source, ttl: r.ttl, enabled: (!r.gate || env[r.gate] === 'on') && (!r.needs || !!env[r.needs]), licence: r.licence })) }, 200, cors.h);
    }

    // data routes are for the app's pages only. A missing Origin (direct calls, scripts) is refused here.
    // This is not authentication (a script can fake the header); it stops casual direct use of the relay.
    if (!origin) return json({ error: 'data routes need an allowed Origin; open the app instead' }, 403);
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    if (rateLimited(ip)) return json({ error: 'too many requests, try again in a few minutes' }, 429, { ...cors.h, 'Retry-After': '120' });
    for (const r of ROUTES) {
      const m = url.pathname.match(r.re);
      if (!m) continue;
      if (r.gate && env[r.gate] !== 'on') return json({ error: 'this source is switched off on this proxy', licence: r.licence }, 403, cors.h);
      if (r.needs && !env[r.needs]) return json({ error: 'this source is not set up on this proxy', licence: r.licence }, 403, cors.h);
      const target = r.upstream(m, env);
      try {
        const load = async () => {
          if (r.before) await r.before();
          const up = await fetch(target, { headers: { 'User-Agent': 'Legtisztasag-proxy/1 (family air-quality board)' }, signal: AbortSignal.timeout(15000) });
          if (!up.ok) throw new Error(`upstream HTTP ${up.status}`);
          if (+up.headers.get('Content-Length') > MAX_BYTES) throw new Error('upstream response too large');
          const raw = { body: up.body ? await readCapped(up, MAX_BYTES) : await up.arrayBuffer(), type: up.headers.get('Content-Type') || 'application/octet-stream' };
          if (raw.body.byteLength > MAX_BYTES) throw new Error('upstream response too large');
          return r.transform ? r.transform(raw.body) : raw;
        };
        // live-only sources skip every cache; their key would also hold the secret token
        const e = r.noStore ? { ...(await load()), at: Date.now(), how: 'LIVE' } : await cached(target, r.ttl, env, load);
        return new Response(e.body, { status: 200, headers: {
          ...cors.h, 'Content-Type': e.type, 'X-Cache': e.how,
          'X-Upstream-Age': String(Math.round((Date.now() - e.at) / 1000)),
          'Cache-Control': r.noStore ? 'no-store' : `public, max-age=${Math.min(r.ttl, 300)}`
        } });
      } catch (err) {
        return json({ error: String(err.message || err), source: r.secret ? new URL(target).host : target }, 502, cors.h);
      }
    }
    return json({ error: 'unknown route' }, 404, cors.h);
  }
};
