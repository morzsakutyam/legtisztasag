// Tests for worker/worker.js with a fake upstream (no network). Runs in the browser.
import worker from '../worker/worker.js';

let upstreamCalls = 0; const nominatimUrls = [];
globalThis.fetch = async (url) => {
  upstreamCalls++;
  if (String(url).includes('feeds-hungary')) return new Response('{"warnings":[]}', { headers: { 'Content-Type': 'application/json' } });
  if (String(url).includes('feeds-testland')) {
    const exp = new Date(Date.now() + 3600e3).toISOString(), old = '2020-01-01T00:00:00Z';
    const info = (lang, ev, lvl, expires) => ({ language: lang, event: ev, onset: old, expires, headline: ev, description: 'd',
      parameter: [{ valueName: 'awareness_level', value: `${lvl}; ${['', 'green', 'yellow', 'orange', 'red'][lvl]}; x` }, { valueName: 'awareness_type', value: '2; snow-ice' }],
      senderName: 'HungaroMet', area: [{ areaDesc: 'Közép-Magyarország', geocode: [{ valueName: 'NUTS2', value: 'HU11' }] }] });
    return new Response(JSON.stringify({ warnings: [
      { alert: { info: [info('en-GB', 'yellow snow', 2, exp), info('hu-HU', 'sárga hó', 2, exp)] } },
      { alert: { info: [info('hu-HU', 'zöld köd', 1, exp)] } },
      { alert: { info: [info('hu-HU', 'narancs régi', 3, old)] } }
    ] }), { headers: { 'Content-Type': 'application/json' } });
  }
  if (String(url).includes('stations/json')) return new Response(JSON.stringify({ data: {
    DEBE010: ['121', 'DEBE010', 'Berlin Wedding', 'Berlin', '', '1984-11-01', '', '13.3493', '52.5430'],
    DEBE001: ['1', 'DEBE001', 'Old', 'Berlin', '', '1975-01-01', '2001-01-01', '13.3', '52.5'],
    DEBE137: ['10381', 'DEBE137', 'zDDR_Kraftf.-IMM Berlin', 'Berlin', '', '1980-01-01', '', '13.4158', '52.5172'] } }), { headers: { 'Content-Type': 'application/json' } });
  if (String(url).includes('feeds-stream')) {   // no Content-Length: 9 chunks of 1 MB
    let k = 0; const chunk = new Uint8Array(1024 * 1024);
    return new Response(new ReadableStream({ pull(c) { if (k++ < 9) c.enqueue(chunk); else c.close(); } }));
  }
  if (String(url).includes('nominatim')) { nominatimUrls.push(String(url));
    return new Response(JSON.stringify({ address: { country_code: 'hu', 'ISO3166-2-lvl6': 'HU-BZ', town: 'Putnok', county: 'Borsod-Abaúj-Zemplén vármegye', road: 'x' } }), { headers: { 'Content-Type': 'application/json' } }); }
  if (String(url).startsWith('https://me.github.io/levego-tabla/')) {
    const f = String(url).slice('https://me.github.io/levego-tabla/'.length);
    if (f === 'index.html') return new Response('<!DOCTYPE html>app', { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Set-Cookie': 'x=1' } });
    if (f === 'js/app.js') return new Response('// app', { headers: { 'Content-Type': 'application/javascript' } });
    return new Response('404', { status: 404 });
  }
  if (String(url).startsWith('https://api.waqi.info/')) {
    if (String(url).includes('token=FAKE-BROKEN')) return new Response('down', { status: 500 });
    return new Response(JSON.stringify({ status: 'ok', data: { city: { name: 'Wien Taborstraße', geo: [48.21, 16.38] }, iaqi: { pm25: { v: 55 } }, time: { iso: new Date().toISOString() } } }), { headers: { 'Content-Type': 'application/json' } });
  }
  if (String(url).includes('feeds-huge')) return new Response('x', { headers: { 'Content-Length': String(9 * 1024 * 1024) } });
  if (String(url).includes('airquality/json')) return new Response(`{"seen":"${url}"}`, { headers: { 'Content-Type': 'application/json' } });
  if (String(url).includes('api/terkep')) return new Response('{"data":[]}', { headers: { 'Content-Type': 'application/json' } });
  if (String(url).includes('feeds-nowhere')) return new Response('nope', { status: 404 });
  return new Response('zipbytes', { headers: { 'Content-Type': 'application/zip' } });
};
// plain request object: browsers would drop a hand-set Origin header
const req = (path, { origin = 'http://localhost:8791', ip = '1.1.1.1', method = 'GET', site } = {}) => {
  const h = { 'cf-connecting-ip': ip, ...(origin ? { origin } : {}), ...(site ? { 'sec-fetch-site': site } : {}) };
  return { url: 'https://proxy.example' + path, method, headers: { get: k => h[k.toLowerCase()] ?? null } };
};
const call = (path, opt, env = {}) => worker.fetch(req(path, opt), env);

const T = [];
const test = (n, f) => T.push([n, f]);
const eq = (a, b, m = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} várt ${JSON.stringify(b)}, kapott ${JSON.stringify(a)}`); };

test('health: verzió és útvonalak, OLM alapból kikapcsolva', async () => {
  const r = await call('/health'); eq(r.status, 200);
  const j = await r.json(); eq(j.ok, true); eq(j.routes.find(x => x.path.includes('hungaromet')).enabled, false);
});
test('Meteoalarm: első kérés MISS, második HIT-MEM, csak 1 upstream hívás', async () => {
  upstreamCalls = 0;
  const a = await call('/meteoalarm/hungary'); eq(a.status, 200); eq(a.headers.get('X-Cache'), 'MISS');
  const b = await call('/meteoalarm/hungary'); eq(b.headers.get('X-Cache'), 'HIT-MEM');
  eq(upstreamCalls, 1); eq(a.headers.get('Access-Control-Allow-Origin'), 'http://localhost:8791');
});
test('HungaroMet térkép: kikapcsolva 403, OLM=on mellett 200', async () => {
  eq((await call('/hungaromet/stations')).status, 403);
  eq((await call('/hungaromet/stations', {}, { OLM: 'on' })).status, 200);
});
test('idegen weboldal: 403; engedélyezett (ALLOWED_ORIGINS): 200', async () => {
  eq((await call('/health', { origin: 'https://evil.example' })).status, 403);
  eq((await call('/health', { origin: 'https://me.github.io' }, { ALLOWED_ORIGINS: 'https://me.github.io' })).status, 200);
});
test('odp: csak weather/ és climate/ alatt; ../ kiszűrve', async () => {
  eq((await call('/odp/weather/warnings/')).status, 200);
  eq((await call('/odp/etc/passwd')).status, 404);
  eq((await call('/odp/weather/../../x')).status, 404, 'URL normalises ../ to /x');
});
test('Meteoalarm tömörítés: csak aktív sárga+, magyar nyelv, régiókód', async () => {
  const j = await (await call('/meteoalarm/testland')).json();
  eq(j.count, 1); eq(j.warnings[0].event, 'sárga hó'); eq(j.warnings[0].level, 2);
  eq(j.warnings[0].color, 'yellow'); eq(j.warnings[0].areas[0].code, 'HU11'); eq(j.warnings[0].sender, 'HungaroMet', 'issuing service kept');
});
test('UBA: csak aktív állomások tömören; mérések csak DE-kódra', async () => {
  const j = await (await call('/uba/stations')).json();
  eq(j.stations, [['DEBE010', 'Berlin Wedding', 52.543, 13.3493]]);
  const a = await (await call('/uba/airquality/DEBE010')).json();
  eq(a.seen.includes('station=DEBE010') && a.seen.includes('/v4/'), true);
  eq((await call('/uba/airquality/XX123')).status, 404);
});
test('Origin nélkül: csak /health; adat-útvonal 403', async () => {
  eq((await call('/health', { origin: null })).status, 200);
  eq((await call('/meteoalarm/hungary', { origin: null })).status, 403);
});
test('túl nagy upstream válasz → 502', async () => {
  const r = await call('/meteoalarm/huge'); eq(r.status, 502);
  eq((await r.json()).error, 'upstream response too large');
});
test('Content-Length nélküli túl nagy válasz: olvasás közben áll le → 502', async () => {
  const r = await call('/meteoalarm/stream'); eq(r.status, 502);
  eq((await r.json()).error, 'upstream response too large');
});
test('Nominatim: tömör régióválasz, közös gyorsítótár, 1 kérés/mp sorban', async () => {
  const t0 = Date.now();
  const [a, b] = await Promise.all([call('/reverse/48.29,20.43'), call('/reverse/47.50,19.04')]);
  eq(await a.json(), { cc: 'HU', iso: ['HU-BZ'], names: ['Putnok', 'Borsod-Abaúj-Zemplén vármegye'] });
  eq(b.status, 200); eq(Date.now() - t0 >= 1000, true, 'second upstream call waited ≥ 1 s');
  eq((await call('/reverse/48.29,20.43')).headers.get('X-Cache'), 'HIT-MEM');
  eq(nominatimUrls.length, 2); eq(nominatimUrls[0].includes('lat=48.29&lon=20.43'), true);
  eq((await call('/reverse/48.2912,20.43')).status, 404, 'only 2-decimal cells (shared answers)');
});
test('upstream hiba → 502 JSON', async () => {
  const r = await call('/meteoalarm/nowhere'); eq(r.status, 502);
});
test('csak GET; OPTIONS előkérés 204', async () => {
  eq((await call('/health', { method: 'POST' })).status, 405);
  eq((await call('/health', { method: 'OPTIONS' })).status, 204);
});
test('családi példány: titkos útvonalon az app, config.js a proxy címével, noindex', async () => {
  const env = { APP_PATH: '/f-test1234', APP_SOURCE: 'https://me.github.io/levego-tabla' };
  const r0 = await call('/f-test1234', { origin: null }, env);
  eq(r0.status, 301); eq(r0.headers.get('Location'), 'https://proxy.example/f-test1234/');
  const r1 = await call('/f-test1234/', { origin: null }, env);
  eq(r1.status, 200); eq(await r1.text(), '<!DOCTYPE html>app');
  eq(r1.headers.get('X-Robots-Tag'), 'noindex, nofollow'); eq(r1.headers.get('Set-Cookie'), null, 'upstream cookies dropped');
  const c = await call('/f-test1234/js/config.js', { origin: 'https://proxy.example' }, env);
  eq(await c.text(), "export const DEFAULT_PROXY = 'https://proxy.example';\n");
  eq((await call('/f-test1234/js/app.js', { origin: 'https://proxy.example' }, env)).status, 200, 'module script, same origin');
  eq((await call('/f-test1234/nincs.js', { origin: null }, env)).status, 404);
});
test('családi példány: saját oldalról jöhet adatkérés; beállítás nélkül nincs app; rossz útvonal nem titok', async () => {
  const env = { APP_PATH: '/f-test1234', APP_SOURCE: 'https://me.github.io/levego-tabla' };
  eq((await call('/meteoalarm/hungary', { origin: 'https://proxy.example', ip: '7.7.7.7' }, env)).status, 200);
  eq((await call('/meteoalarm/hungary', { origin: null, site: 'same-origin', ip: '7.7.7.7' }, env)).status, 200, 'same-origin GET without Origin');
  eq((await call('/meteoalarm/hungary', { origin: null, site: 'cross-site', ip: '7.7.7.7' }, env)).status, 403, 'cross-site without Origin');
  eq((await call('/f-test1234/', { origin: null })).status, 403, 'no APP_* set: treated as a data route');
  eq((await call('/f-test1235/', { origin: null }, env)).status, 403, 'other path');
  eq((await call('/x/', { origin: null }, { APP_PATH: '/x', APP_SOURCE: 'https://me.github.io/levego-tabla' })).status, 403, 'too short to be secret');
  const h = JSON.stringify(await (await call('/health', { origin: null }, env)).json());
  eq(h.includes('f-test1234'), false, 'health never reveals the path');
});
test('WAQI: kulcs nélkül 403; kulccsal élő válasz, nincs gyorsítótár, a kulcs sehol nem jelenik meg', async () => {
  eq((await call('/waqi/48.21,16.38', { ip: '7.7.7.1' })).status, 403, 'no token set');
  const env = { WAQI_TOKEN: 'FAKE-SECRET-1' };
  upstreamCalls = 0;
  const a = await call('/waqi/48.21,16.38', { ip: '7.7.7.1' }, env), b = await call('/waqi/48.21,16.38', { ip: '7.7.7.1' }, env);
  eq(a.status, 200); eq(a.headers.get('X-Cache'), 'LIVE'); eq(a.headers.get('Cache-Control'), 'no-store');
  eq(upstreamCalls, 2, 'never cached (WAQI terms)');
  const text = await a.text(); eq(text.includes('FAKE-SECRET'), false, 'token in body'); eq(JSON.parse(text).status, 'ok'); await b.text();
  const err = await call('/waqi/48.21,16.38', { ip: '7.7.7.1' }, { WAQI_TOKEN: 'FAKE-BROKEN' });
  eq(err.status, 502); const et = await err.text(); eq(et.includes('FAKE-BROKEN'), false, 'token in error: ' + et);
  const h = await (await call('/health', {}, env)).text(); eq(h.includes('FAKE-SECRET'), false, 'token in health');
  eq(JSON.parse(h).routes.find(x => x.path.includes('waqi')).enabled, true);
  eq((await call('/waqi/48.2,16.38', { ip: '7.7.7.1' }, env)).status, 404, 'coordinates must be rounded to 2 decimals');
});
test('sebességkorlát: 120 kérés / 10 perc / látogató', async () => {
  let last;
  for (let k = 0; k < 121; k++) last = await call('/meteoalarm/hungary', { ip: '9.9.9.9' });
  eq(last.status, 429);
  eq((await call('/meteoalarm/hungary', { ip: '8.8.8.8' })).status, 200, 'other visitor');
});

const out = document.getElementById('out'); let pass = 0;
for (const [n, f] of T) {
  const li = document.createElement('li');
  try { await f(); li.textContent = '✔ ' + n; li.className = 'ok'; pass++; }
  catch (e) { li.textContent = '✘ ' + n + ' — ' + e.message; li.className = 'bad'; }
  out.append(li);
}
document.getElementById('sum').textContent = `${pass}/${T.length} proxy-teszt sikeres`;
