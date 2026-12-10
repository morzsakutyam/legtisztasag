// Unit tests for the advice engine. Open tests/index.html in a browser (served over http).
import { advise, cleanestWindow, heatStage, confidence, pmForAdvice, warningFlags, hazardFlags, smogFlags } from '../js/advice.js';
import { ubaLatest, ubaTime, aqiToConc, waqiStation, fetchWaqi, parseEffisPoints, floodLevel, floodBase, floodVerdict, nearQuakes } from '../js/sources/extra.js';
import { inkOn } from '../js/indicators.js';
import { wallClock } from '../js/sources/openmeteo.js';
import { fullDayMeans, sustained3h, runHours } from '../js/snapshot.js';
import { sortRows } from '../js/compare.js';
import { officialSnap, corrFactor, fadeSeries, applyCorrection } from '../js/snapshot.js';
import { bandFromColor, matchWarnings, huNuts2, parseArso, lombardiaPick, zonedToUtc, parseHuUv, HU_UV_REGION, unzipFirst, utmToLatLon, bolzanoStations, bolzanoLatest, safeColor, hungarometStations } from '../js/sources/official.js';
import { stripSvg, weekVsNormal, dayName } from '../js/strip.js';

const R = await fetch('../rules/thresholds.json').then(r => r.json());
const A = await fetch('../rules/advice.json').then(r => r.json());

// hourly local times from a start hour on 2026-12-07
const hours = (start, n = 25) => Array.from({ length: n }, (_, k) => {
  const d = new Date(Date.UTC(2026, 11, 7, start + k));
  return d.toISOString().slice(0, 13) + ':00';
});
const flat = (v, n = 25) => Array(n).fill(v);

// a clean, mild winter day in Budapest
function base(over = {}) {
  const s = {
    tz: 'Europe/Budapest', cc: 'HU', europe: true, hour: 9, times: hours(9),
    v: { pm2_5: 4, pm10: 8, nitrogen_dioxide: 8, ozone: 40, sulphur_dioxide: 2, carbon_monoxide: 200 },
    avg24: { pm2_5: 5, pm10: 9 }, fc: { pm2_5: flat(4), ozone: flat(40) }, dailyPm10: [9, 8],
    causes: { dust: 0, pm10_wildfires: 0, residential_elementary_carbon: 0.3, pm2_5_total_organic_matter: 1, secondary_inorganic_aerosol: 1 },
    pollen: {}, uvMax: 1, sensors: null,
    wx: { temp: 5, apparent: 3, wind: 12, rh: 70, blh: 800, inv: -9, capeMax: 0, apparentMin: 1, dailyMeans: [4, 5, 5] }
  };
  return deepMerge(s, over);
}
function deepMerge(a, b) {
  for (const [k, v] of Object.entries(b)) a[k] = v && typeof v === 'object' && !Array.isArray(v) && a[k] ? deepMerge({ ...a[k] }, v) : v;
  return a;
}
const OV = { level: 'ovatos', sensitive: false, pollen: [], people: 2 };
const HIV = { ...OV, level: 'hivatalos' };
const ids = list => list.map(x => x.id);

const T = [];
const test = (name, fn) => T.push([name, fn]);
const eq = (a, b, m = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} várt ${JSON.stringify(b)}, kapott ${JSON.stringify(a)}`); };
const yes = (c, m) => { if (!c) throw new Error(m); };

test('tiszta nap: jó, szellőztess most, nincs zászló', () => {
  const r = advise(base(), A, R, OV);
  eq(r.verdict.text, 'jó'); eq(r.actions[0].id, 'airing');
  yes(r.actions[0].text.includes('most 5–10 perc'), r.actions[0].text);
  eq(r.flags.length, 0, 'flags'); eq(r.why, 'Nincs jelentős szennyező');
  yes(!ids(r.actions).includes('ffp2'), 'no ffp2');
});

test('szmog (Budapest, fűtés + inverzió), Óvatos: 3 legfontosabb tanács és zászlók', () => {
  const s = base({ v: { pm2_5: 95, pm10: 110, nitrogen_dioxide: 40 }, avg24: { pm2_5: 70, pm10: 95 }, dailyPm10: [105, 110, 108],
    causes: { residential_elementary_carbon: 3 }, wx: { blh: 80, inv: 1 }, fc: { pm2_5: flat(95) } });
  const r = advise(s, A, R, OV);
  eq(r.verdict.text, 'nagyon rossz');
  eq(ids(r.actions), ['airing', 'indoors', 'ffp2']);
  yes(ids(r.more).includes('exercise') && ids(r.more).includes('roads'), 'more: exercise+roads');
  yes(r.why.includes('fűtés füstje') && r.why.includes('inverzió'), r.why);
  const f = ids(r.flags);
  yes(f.includes('smog') && f.includes('euInfo') && f.includes('inversion'), f.join());
  yes(r.flags.find(x => x.id === 'smog').text.includes('riasztási'), 'smog alert level');
});

test('szmog, Csak hivatalos: nincs FFP2, légtisztító, mellékutca', () => {
  const s = base({ v: { pm2_5: 95, pm10: 110, nitrogen_dioxide: 40 }, fc: { pm2_5: flat(95) } });
  const r = advise(s, A, R, HIV);
  const all = ids([...r.actions, ...r.more]);
  yes(all.includes('airing'), 'airing stays');
  yes(!all.includes('ffp2') && !all.includes('indoors') && !all.includes('roads') && !all.includes('exercise'), all.join());
});

test('szellőztetés később: tisztább ablak 13–15 h', () => {
  const pm = [60, 60, 55, 50, 20, 18, 22, 40, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60];
  const r = advise(base({ v: { pm2_5: 60 }, fc: { pm2_5: pm } }), A, R, OV);
  const a = r.actions.find(x => x.id === 'airing');
  yes(a.text.includes('13–15'), a.text); eq(r.window.label, '13–15');
  yes(r.rhythm.includes('4–5') && r.rhythm.includes('13–15'), r.rhythm);
});

test('legtisztább ablak csak 7–22 h között (éjjel nem)', () => {
  const t = hours(20), v = flat(30); v[5] = 1; v[6] = 1;   // 01–03 h at night is cleanest
  v[13] = 10; v[14] = 10;                                  // 09–11 h next morning
  const w = cleanestWindow(t, v);
  eq(w.label, 'holnap 9–11');
});

test('pollen: megjelölt nyír erős → Óvatos tanács (C); Hivatalos → zászló (A)', () => {
  const s = base({ pollen: { birch_pollen: 120, grass_pollen: 3 } });
  const r = advise(s, A, R, { ...OV, pollen: ['birch_pollen'] });
  const p = r.actions.find(x => x.id === 'pollen');
  yes(p && p.text.startsWith('Nyír') && p.text.includes('erős') && p.grade === 'C', JSON.stringify(p));
  const h = advise(s, A, R, { ...HIV, pollen: ['birch_pollen'] });
  yes(!ids([...h.actions, ...h.more]).includes('pollen'), 'no pollen action');
  eq(h.flags.find(x => x.id === 'pollen').grade, 'A');
});

test('pollen: nem megjelölt faj nem jelenik meg', () => {
  const r = advise(base({ pollen: { birch_pollen: 120 } }), A, R, { ...OV, pollen: ['grass_pollen'] });
  yes(!ids([...r.actions, ...r.more]).includes('pollen'), 'hidden');
});

test('hőség: 3 nap ≥ 27 °C → 3. fokozat; 25–27 → 2. fokozat', () => {
  const H = A.rules.heat;
  eq(heatStage([27.5, 28, 27.2], H)?.stage, 3);
  eq(heatStage([26, 27.5, 28, 27.2], H)?.stage, 2);
  eq(heatStage([26, 24, 28], H), null);
  const r = advise(base({ wx: { temp: 31, dailyMeans: [27.5, 28, 27.2] } }), A, R, OV);
  yes(ids(r.flags).includes('heat') && ids([...r.actions, ...r.more]).includes('heat'), 'heat flag+action');
  yes(r.actions[0].text.includes('15–25'), 'summer purge length');
});

test('Óvatos: magasabb szenzorérték → azzal számol; párásan nem', () => {
  const s = base({ v: { pm2_5: 20 }, sensors: { pm25: 60, count: 5, humid: false } });
  eq(pmForAdvice(s, OV), { v: 60, from: 'szenzorok' });
  eq(pmForAdvice(s, HIV), { v: 20, from: 'modell' });
  eq(confidence(s).label, 'a források eltérnek');
  yes(ids(advise(s, A, R, OV).actions).includes('ffp2'), 'ffp2 on sensor value');
  const h = base({ v: { pm2_5: 20 }, sensors: { pm25: 60, count: 5, humid: true } });
  eq(pmForAdvice(h, OV).v, 20);
  eq(confidence(h).label, 'csak modell (a szenzorok párásak)');
  yes(ids(advise(h, A, R, OV).flags).includes('humidSensors'), 'humid flag');
});

test('megbízhatóság: egyező szenzorok ●●○, nincs szenzor ●○○, globális modell jelölve', () => {
  eq(confidence(base({ v: { pm2_5: 20 }, sensors: { pm25: 24, count: 4, humid: false } })).dots, 2);
  eq(confidence(base()).label, 'csak modell');
  eq(confidence(base({ europe: false })).label, 'csak modell · durva globális modell');
  eq(confidence(base({ sensors: { pm25: 5, count: 2, humid: false } })).label, 'csak modell (kevés szenzor)');
});

test('érzékeny mód: "rossz" sávban már bent maradás', () => {
  const s = base({ v: { pm2_5: 60 }, fc: { pm2_5: flat(60) } });
  yes(!ids([...advise(s, A, R, OV).actions, ...advise(s, A, R, OV).more]).includes('indoors'), 'not for general');
  yes(ids([...advise(s, A, R, { ...OV, sensitive: true }).actions, ...advise(s, A, R, { ...OV, sensitive: true }).more]).includes('indoors'), 'sensitive');
});

test('erdőtűzfüst: zászló + Hivatalos FFP2 (A) nagyon rossz sávban', () => {
  const s = base({ v: { pm2_5: 100, pm10: 120 }, causes: { pm10_wildfires: 40 }, fc: { pm2_5: flat(100) } });
  const r = advise(s, A, R, HIV);
  yes(ids(r.flags).includes('smoke'), 'smoke flag');
  eq([...r.actions, ...r.more].find(x => x.id === 'ffp2')?.grade, 'A');
  yes(advise(s, A, R, OV).why.startsWith('Erdőtűzfüst'), 'why smoke');
});

test('szaharai por felismerése', () => {
  const r = advise(base({ v: { pm2_5: 30, pm10: 90 }, causes: { dust: 50 } }), A, R, OV);
  yes(ids(r.flags).includes('dust') && r.why.startsWith('Szaharai por'), r.why);
});

test('UV 7 → "magas", magasabb prioritás', () => {
  const r = advise(base({ uvMax: 7 }), A, R, OV);
  const u = [...r.actions, ...r.more].find(x => x.id === 'uv');
  yes(u && u.text.includes('magas') && u.prio === 55, JSON.stringify(u));
});

test('szmogriadó-zászló csak magyar helyen', () => {
  const s = base({ tz: 'Europe/Rome', cc: 'IT', v: { pm10: 110 }, dailyPm10: [105, 110] });
  yes(!ids(advise(s, A, R, OV).flags).includes('smog'), 'no HU flag in Italy');
});

test('zivatarasztma: CAPE ≥ 1000 + fűpollen ≥ 20', () => {
  const r = advise(base({ pollen: { grass_pollen: 40 }, wx: { capeMax: 1500 } }), A, R, OV);
  yes(ids(r.flags).includes('stormAsthma'), 'flag');
  yes(!ids(advise(base({ pollen: { grass_pollen: 40 }, wx: { capeMax: 1500 } }), A, R, HIV).flags).includes('stormAsthma'), 'not in hivatalos');
});

test('ritmus: 0 fő → nincs, 1 fő → 2–3', () => {
  eq(advise(base(), A, R, { ...OV, people: 0 }).rhythm, null);
  yes(advise(base(), A, R, { ...OV, people: 1 }).rhythm.includes('2–3'), 'one person');
});

test('ózon: délutáni csúcs > 100 → reggeli sport', () => {
  const o = flat(40); o[6] = 130;
  const r = advise(base({ fc: { ozone: o } }), A, R, OV);
  yes([...r.actions, ...r.more].find(x => x.id === 'ozone')?.text.includes('130'), 'ozone');
});

test('legfeljebb 3 fő tanács', () => {
  const s = base({ v: { pm2_5: 95, pm10: 110, nitrogen_dioxide: 40 }, uvMax: 7, pollen: { birch_pollen: 300 }, fc: { pm2_5: flat(95) } });
  eq(advise(s, A, R, OV).actions.length, 3);
});

/* ---------- 48 h strip and 7 days vs normal ---------- */
test('7 nap vs szokásos: 1,2× felett rosszabb, 0,8× alatt jobb', () => {
  const vals = [...flat(30, 168), ...flat(80, 96)];
  eq(weekVsNormal(vals, 167, { pm2_5: 20, years: [2021, 2025] }).trend.word, 'rosszabb a szokásosnál');
  eq(weekVsNormal(vals, 167, { pm2_5: 40 }).trend.word, 'jobb a szokásosnál');
  eq(weekVsNormal(vals, 167, { pm2_5: 30 }).trend.word, 'szokásos');
  eq(weekVsNormal(vals, 167, { pm2_5: 30 }).peak, 80);
  eq(weekVsNormal(flat(30, 50), 49, { pm2_5: 30 }).week, null, 'too few hours');
  eq(weekVsNormal(vals, 167, null).trend, null, 'no baseline');
});

test('napnevek: ma, holnap, holnapután, hét napja', () => {
  eq(dayName('2026-12-07', '2026-12-07'), 'ma');
  eq(dayName('2026-12-08', '2026-12-07'), 'holnap');
  eq(dayName('2026-12-09', '2026-12-07'), 'holnapután');
  eq(dayName('2026-12-10', '2026-12-07'), 'csütörtök');
});

test('48 órás sáv: 48 oszlop, csillag a legtisztább ablaknál, éjfél jelölve', () => {
  const t = hours(18, 60), v = flat(40, 60);
  const svg = stripSvg(t, v, 0, R, { k: 15, label: 'holnap 9–11', mean: 10 });
  eq((svg.match(/<rect [^>]*fill=/g) || []).length, 48);
  yes(svg.includes('★') && svg.includes('class="win"'), 'star');
  yes(svg.includes('>holnap<') && svg.includes('>holnapután<'), 'midnight labels');
  eq(stripSvg(t, flat(null, 60), 0, R, null), '', 'empty when no data');
});

/* ---------- official stations and warnings (step 7) ---------- */
const NOW = Date.now();
const offRaw = (over = {}) => ({ source: 'ARSO', name: 'LJ Bežigrad', dist: 2.4, values: { pm2_5: { v: 38, t: NOW - 3600e3, avg: '1h' }, nitrogen_dioxide: { v: 30, t: NOW - 3600e3, avg: '1h' } }, ...over });

test('hivatalos: közeli friss állomás → 3 pont; messzi vagy régi → nem', () => {
  eq(confidence(base({ official: officialSnap(offRaw(), R, NOW) })).dots, 3);
  eq(confidence(base({ official: officialSnap(offRaw({ dist: 25 }), R, NOW) })).dots, 1, 'far');
  const old = offRaw({ values: { pm2_5: { v: 38, t: NOW - 5 * 3600e3, avg: '1h' } } });
  eq(confidence(base({ official: officialSnap(old, R, NOW) })).dots, 1, 'stale');
  const daily = offRaw({ values: { pm10: { v: 60, t: NOW - 3600e3, avg: '24h' } } });
  eq(officialSnap(daily, R, NOW).usable, false, 'daily means are not "now"');
});
test('hivatalos szint: az állomás helyettesíti a modellt; Óvatos: a rosszabbat veszi', () => {
  const s = base({ v: { pm2_5: 60 }, official: officialSnap(offRaw(), R, NOW) });
  const h = advise(s, A, R, HIV), o = advise(s, A, R, OV);
  eq(h.pm.from, 'hivatalos'); eq(h.pm.v, 38); eq(h.verdict.text, 'közepes');
  eq(o.pm.from, 'modell'); eq(o.pm.v, 60); eq(o.verdict.text, 'rossz');
  const low = base({ v: { pm2_5: 10 }, official: officialSnap(offRaw(), R, NOW) });
  eq(pmForAdvice(low, OV).from, 'hivatalos', 'Óvatos takes the higher station value');
});
test('HungaroMet szín → EEA-sáv; Hivatalos: az index dönt, Óvatos: emelheti', () => {
  eq(bandFromColor('#FF5050', R.families.eaqi.colors), 3);
  eq(bandFromColor('#123456', R.families.eaqi.colors), null);
  const hm = { source: 'HungaroMet', name: 'Budapest Teleki tér', dist: 1.2, values: {}, color: '#ff5050', colorTime: NOW - 600e3 };
  const s = base({ official: officialSnap(hm, R, NOW) });
  eq(advise(s, A, R, HIV).verdict.text, 'rossz'); eq(advise(s, A, R, HIV).verdict.id, 'index');
  eq(advise(s, A, R, OV).verdict.text, 'rossz', 'raises the clean model');
  yes(advise(s, A, R, OV).why.includes('hivatalos'), 'why mentions the station');
  // the model says "very bad", the station's index says better: the measurement wins, the model is only noted
  const smog = base({ v: { pm2_5: 99 }, official: officialSnap({ ...hm, color: '#50ccaa' }, R, NOW) });
  const r = advise(smog, A, R, OV);
  eq(r.verdict.id, 'index', 'station index wins over the model'); eq(r.conf.dots, 3);
  yes(r.modelGap && r.modelGap.worse, 'model gap noted'); yes(!ids(r.actions).includes('ffp2'), 'no mask on the model estimate');
  // measured sensors that read worse than the index raise it in Óvatos, not in Hivatalos
  const sens = base({ v: { pm2_5: 5 }, sensors: { pm25: 80, count: 5, humid: false }, official: officialSnap({ ...hm, color: '#50ccaa' }, R, NOW) });
  eq(advise(sens, A, R, OV).pm.from, 'szenzorok'); yes(advise(sens, A, R, OV).verdict.i >= 3, 'raised by sensors');
  eq(advise(sens, A, R, HIV).verdict.id, 'index');
});
test('modell az állomáshoz igazítva: most teljes, 24 óra alatt elhalványul, korlátos', () => {
  eq(corrFactor(78, 38).toFixed(3), '0.487'); eq(corrFactor(10, 100), 4, 'capped'); eq(corrFactor(0.5, 10), null, 'model ~0');
  const f = fadeSeries([10, 10, 10, 10], 0.5, 1, 2);
  eq(f, [10, 5, 7.5, 10], 'past kept, full now, fading');
  const s = applyCorrection(base({ v: { pm2_5: 78 }, fc: { pm2_5: flat(78) }, official: officialSnap(offRaw(), R, NOW) }));
  eq(Math.round(s.v.pm2_5), 38); eq(Math.round(s.fc.pm2_5[0]), 38); eq(s.fc.pm2_5[24], 78, 'gone after 24 h');
  eq(Math.round(s.correction.nitrogen_dioxide.f * 8), 30, 'NO₂ too');
  eq(advise(s, A, R, OV).verdict.text, 'közepes', 'Óvatos no longer alarms on the raw model');
  const far = applyCorrection(base({ v: { pm2_5: 78 }, official: officialSnap(offRaw({ dist: 25 }), R, NOW) }));
  eq(far.v.pm2_5, 78, 'far station: no correction'); eq(far.correction, undefined);
});
test('HungaroMet UV: régió kiválasztása, Hivatalos az előrejelzést, Óvatos a nagyobbat használja', async () => {
  const xml = '<forecasts><forecast><valid date="2026.07.08."/><place name="Pest és Budapest"><parameters><max>7.6</max><maxlevel>Erős</maxlevel><avg>4</avg></parameters></place><place name="Dél-Alföld"><parameters><max>8.1</max><maxlevel>Erős</maxlevel></parameters></place></forecast></forecasts>';
  eq(parseHuUv(xml, HU_UV_REGION[huNuts2('HU-BU')]), [{ date: '2026-07-08', max: 7.6, avg: 4, level: 'Erős' }]);
  eq(await unzipFirst(new TextEncoder().encode(xml).buffer), xml, 'plain XML passes through');
  const s = base({ uvMax: 5, uvOfficial: { max: 7.6, level: 'Erős' } });
  yes(advise(s, A, R, OV).actions.concat(advise(s, A, R, OV).more).find(a => a.id === 'uv').text.includes('8'), 'Óvatos: max(7.6, 5) → 8');
  const h = advise(base({ uvMax: 9, uvOfficial: { max: 7.6 } }), A, R, HIV);
  yes(h.actions.concat(h.more).find(a => a.id === 'uv').text.includes('8'), 'Hivatalos: the official 7.6, not the model 9');
});
test('Dél-Tirol: UTM 32N → földrajzi koordináta, hibás állomások kiszűrve, -1 = hiányzó', () => {
  const p = utmToLatLon(679749, 5150302, 32);   // Bolzano 4 - Via C.Augusta: 46.4823 N, 11.3418 E
  yes(Math.abs(p.lat - 46.4823) < 0.003 && Math.abs(p.lon - 11.3418) < 0.003, JSON.stringify(p));
  const geo = { features: [{ properties: { SCODE: 'BZ', NAME_I: 'Bolzano' }, geometry: { coordinates: [671616, 5126161] } },
    { properties: { SCODE: 'BZ1', NAME_I: 'x' }, geometry: { coordinates: [0, 0] } },
    { properties: { SCODE: 'BZ4', NAME_I: 'Bolzano 4' }, geometry: { coordinates: [679749, 5150302] } }] };
  eq(bolzanoStations(geo).map(s => s.code), ['BZ4']);
  eq(bolzanoLatest([{ DATE: '2026-12-07T21:00:00+01:00', VALUE: 12 }, { DATE: '2026-12-07T22:00:00+01:00', VALUE: -1 }]),
    { v: 12, t: Date.parse('2026-12-07T20:00:00Z'), avg: '1h' });
});
test('összehasonlítás: rendezés most / 4 nap szerint, hibás sor a végére', () => {
  const r = (n, i, pm, peak) => ({ place: { name: n }, verdict: { i }, pm, peak });
  const rows = [r('A', 3, 60, 80), r('B', 1, 8, 40), { place: { name: 'X' }, error: 'x' }, r('C', 1, 12, 20)];
  eq(sortRows(rows, 'fav').map(x => x.place.name), ['A', 'B', 'X', 'C']);
  eq(sortRows(rows, 'now').map(x => x.place.name), ['B', 'C', 'A', 'X']);
  eq(sortRows(rows, 'peak').map(x => x.place.name), ['C', 'B', 'A', 'X']);
});
test('Meteoalarm: magyar régiókód (vármegye → NUTS2), olasz és osztrák név, szlovén égtáj', () => {
  const W = [{ areas: [{ code: 'HU21', desc: 'Közép-Dunántúl' }] }, { areas: [{ code: 'HU22', desc: 'Nyugat-Dunántúl' }] }];
  eq(matchWarnings(W, { cc: 'HU', iso: ['HU-FE'], names: ['Székesfehérvár', 'Fejér megye', 'Dunántúl'] }).length, 1, 'only HU21');
  eq(huNuts2('HU-BU'), 'HU11');
  const I = [{ areas: [{ code: 'IT008', desc: 'Emilia e Romagna' }] }, { areas: [{ code: 'IT003', desc: 'Lombardia' }] }];
  eq(matchWarnings(I, { cc: 'IT', iso: [], names: ['Bologna', 'Emilia-Romagna'] })[0].areas[0].code, 'IT008');
  const Au = [{ areas: [{ code: 'AT305', desc: 'Amstetten' }] }, { areas: [{ code: 'AT206', desc: 'Spittal an der Drau' }] }];
  eq(matchWarnings(Au, { cc: 'AT', iso: [], names: ['Amstetten', 'Bezirk Amstetten', 'Niederösterreich'] }).length, 1);
  const S = [{ areas: [{ code: '', desc: 'Slovenia / North-East' }] }, { areas: [{ code: '', desc: 'Slovenia / South-West' }] }];
  eq(matchWarnings(S, { cc: 'SI', names: ['Maribor'] }, 46.55, 15.65)[0].areas[0].desc, 'Slovenia / North-East');
});
test('Meteoalarm zászló: szín és típus magyarul, egy zászló típusonként, súlyosság a szinttől', () => {
  const w = (lvl, on, ex) => ({ type: 'Fog', level: lvl, color: lvl === 3 ? 'orange' : 'yellow', event: 'x', onset: on, expires: ex, areas: [{ desc: 'Lombardia' }] });
  const f = warningFlags([w(2, '2026-12-07T18:00:00Z', '2026-12-08T09:00:00Z'), w(2, '2026-12-08T18:00:00Z', '2026-12-09T09:00:00Z'), w(3, '2026-12-07T18:00:00Z', '2026-12-08T09:00:00Z')], A.rules.warnings, 'Europe/Rome', Date.parse('2026-12-07T20:00:00Z'));
  eq(f.length, 2); yes(f[0].text.startsWith('Meteoalarm sárga figyelmeztetés: köd — Lombardia, most'), f[0].text);
  eq(f[1].sev, 2); yes(f[1].text.includes('narancssárga'), 'orange');
});
test('ARSO XML és ARPA Lombardia feldolgozása, helyi idő → UTC', () => {
  eq(new Date(zonedToUtc('2026-12-07 22:00', 'Europe/Ljubljana')).toISOString(), '2026-12-07T21:00:00.000Z');
  eq(new Date(zonedToUtc('2026-07-07T22:00:00.000', 'Europe/Rome')).toISOString(), '2026-07-07T20:00:00.000Z', 'summer time');
  const xml = '<x><postaja sifra="E403" wgs84_dolzina="14.51" wgs84_sirina="46.07"><merilno_mesto>LJ Bežigrad</merilno_mesto><datum_do>2026-12-07 22:00</datum_do><co>0.8</co><no2/><pm2.5>38</pm2.5></postaja></x>';
  const st = parseArso(xml)[0];
  eq(st.values.carbon_monoxide.v, 800, 'mg → µg'); eq(st.values.pm2_5.v, 38); eq('nitrogen_dioxide' in st.values, false, 'empty tag skipped');
  const sensors = [{ idsensore: '1', nometiposensore: 'Particelle sospese PM2.5', unitamisura: 'µg/m³', lat: '45.54', lng: '10.22', nomestazione: 'A' },
    { idsensore: '2', nometiposensore: 'Particelle sospese PM2.5', unitamisura: 'µg/m³', lat: '45.60', lng: '10.30', nomestazione: 'B' },
    { idsensore: '3', nometiposensore: 'Monossido di Carbonio', unitamisura: 'mg/m³', lat: '45.54', lng: '10.22', nomestazione: 'A' },
    { idsensore: '4', nometiposensore: 'Biossido di Azoto', unitamisura: 'µg/m³', lat: '45.54', lng: '10.22', nomestazione: 'A' },
    { idsensore: '5', nometiposensore: 'Biossido di Azoto', unitamisura: 'µg/m³', lat: '45.58', lng: '10.25', nomestazione: 'C' }];
  const vals = [{ idsensore: '1', data: '2026-12-07T00:00:00.000', valore: '-9999' }, { idsensore: '2', data: '2026-12-06T00:00:00.000', valore: '41' },
    { idsensore: '3', data: '2026-12-07T22:00:00.000', valore: '0.9' },
    { idsensore: '4', data: '2026-12-07T08:00:00.000', valore: '36' }, { idsensore: '5', data: '2026-12-07T22:00:00.000', valore: '50' }];
  const b = lombardiaPick(sensors, vals, 45.54, 10.22, Date.parse('2026-12-07T21:30:00Z'));
  eq(b.pm2_5.station, 'B', 'nearest sensor WITH a valid value'); eq(b.pm2_5.avg, '24h'); eq(b.carbon_monoxide.v, 900);
  eq(b.nitrogen_dioxide.station, 'C', 'fresh value beats a stale one next door'); eq(b.nitrogen_dioxide.v, 50);
});

// run
/* ---------- step 9 sources ---------- */
test('UBA: utolsó óra komponensenként, CO mg→µg, PM óránkénti, fix CET (nyáron is UTC+1)', () => {
  const v = ubaLatest({ data: { 121: {
    '2026-12-07 10:00:00': ['2026-12-07 11:00:00', 1, 0, [9, '8', 1, 0], [5, 30, 1, 0]],
    '2026-12-07 11:00:00': ['2026-12-07 12:00:00', 1, 0, [5, 41, 1, 0], [2, 0.4, 1, 0], [3, null, 0, 0]] } } });
  eq(v.pm2_5.v, 8); eq(v.pm2_5.avg, '1h'); eq(v.nitrogen_dioxide.v, 41); eq(v.carbon_monoxide.v, 400); eq(v.carbon_monoxide.avg, '8h');
  eq(new Date(v.nitrogen_dioxide.t).toISOString(), '2026-12-07T11:00:00.000Z'); eq(v.ozone, undefined);
  eq(new Date(ubaTime('2026-07-01 12:00:00')).toISOString(), '2026-07-01T11:00:00.000Z', 'summer: still UTC+1');
  const o = officialSnap({ source: 'UBA', name: 'x', dist: 1, values: { pm2_5: { v: 9, t: NOW - 30 * 60000, avg: '1h' } } }, R, NOW);
  eq(o.v.pm2_5, 9, 'UBA PM counts as now');
});
test('szmog: teljes napi PM10-átlag, holnapi javulás; gázok 3 egymást követő órában', () => {
  const S = A.rules.smog;
  eq(smogFlags(base({ dailyPm10: [80, 85, 60] }), S)[0].text.includes('ma a tájékoztatási'), true, 'improvement tomorrow');
  yes(smogFlags(base({ dailyPm10: [80, 85, 90] }), S)[0].text.includes('tájékoztatási fokozat feltételei'), 'info stage');
  eq(smogFlags(base({ dailyPm10: [60, 70, 90] }), S).length, 0);
  eq(sustained3h([100, 360, 370, 100, 380, 390, 355, 10], 2), 355, 'best 3-hour run');
  eq(smogFlags(base({ sustained: { nitrogen_dioxide: 340 } }), S).length, 0, 'single spike is not enough');
  yes(smogFlags(base({ sustained: { nitrogen_dioxide: 410 } }), S)[0].text.includes('riasztási'), 'NO₂ alert');
  // round 2: unknown tomorrow is not "no improvement"; > 72 h above the information level is the other alert route
  const nf = smogFlags(base({ dailyPm10: [95, 100, null] }), S)[0].text;
  yes(nf.includes('előrejelzés nélkül') && !nf.includes('riasztási fokozat'), nf);
  const so2 = Array(100).fill(420);   // SO₂ 420 for 100 h: above info (400), never alert (500)
  eq(runHours(so2, 50, 400), 100);
  yes(smogFlags(base({ sustained: { sulphur_dioxide: 420 }, series: { sulphur_dioxide: so2 }, nowI: 50 }), S)[0].text.includes('72'), '72 h route');
  const short = Array(60).fill(420);
  yes(!smogFlags(base({ sustained: { sulphur_dioxide: 420 }, series: { sulphur_dioxide: short }, nowI: 30 }), S)[0].text.includes('72'), '60 h is not enough');
  const t = ['2026-12-06T00:00', ...Array.from({ length: 71 }, (_, k) => new Date(Date.UTC(2026, 11, 6, k + 1)).toISOString().slice(0, 16))];
  const d = fullDayMeans(t, t.map((_, k) => k < 24 ? 10 : k < 48 ? 20 : 30), 30);
  eq(d, [10, 20, 30]);
});
test('Óvatos: modell nélkül a használható szenzorok adják az értéket; WAQI nem korrigál', () => {
  const s = base({ v: { pm2_5: null }, sensors: { pm25: 30, count: 4, radiusKm: 5, humid: false } });
  eq(pmForAdvice(s, OV), { v: 30, from: 'szenzorok' }); yes(confidence(s).label.includes('csak közeli szenzorok'), confidence(s).label);
  const w = officialSnap({ source: 'WAQI', name: 'w', dist: 2, values: { pm2_5: { v: 40, t: NOW - 600000, avg: '1h' } } }, R, NOW);
  eq(applyCorrection(base({ v: { pm2_5: 10 }, official: w })).correction, undefined);
  eq(confidence(base({ official: w })).dots, 2);
});
test('HungaroMet szín: csak #rrggbb fogadható el (HTML-befecskendezés ellen)', () => {
  eq(safeColor('#50ccaa'), '#50ccaa'); eq(safeColor('red" onmouseover="x'), ''); eq(safeColor('#50ccaa;background:url(x)'), '');
  eq(hungarometStations({ data: [{ stationName: 'a', latitude: '47', longitude: '19', indexColor: '"><img src=x>' }] })[0].color, '');
});
test('Meteoalarm: azonos típusú figyelmeztetések térségei összeadódnak', () => {
  const W = A.rules.warnings, mk = (a, on, ex) => ({ type: 'wind', level: 2, color: 'yellow', onset: on, expires: ex, areas: [{ desc: a }] });
  const f = warningFlags([mk('Pest', '2026-12-08T10:00:00Z', '2026-12-08T18:00:00Z'), mk('Budapest', '2026-12-08T08:00:00Z', '2026-12-08T20:00:00Z')], W, 'Europe/Budapest', Date.parse('2026-12-08T07:00:00Z'));
  eq(f.length, 1); yes(f[0].text.includes('Pest') && f[0].text.includes('Budapest'), f[0].text);
});
test('rossz XML: hiba, nem üres eredmény', () => {
  let threw = false; try { parseArso('<html><body>502 Bad Gateway</body>'); } catch { threw = true; }
  eq(threw, true);
});
test('WAQI: US AQI → µg/m³ (EPA 2012 töréspontok), csak kulccsal', async () => {
  eq(aqiToConc('pm2_5', 50), 12); eq(Math.round(aqiToConc('pm2_5', 100) * 10) / 10, 35.4); eq(aqiToConc('pm10', 50), 54);
  eq(Math.round(aqiToConc('pm2_5', 153)), 59);
  const s = waqiStation({ status: 'ok', data: { city: { geo: ['47.5', '19.1'], name: 'X' }, time: { iso: '2026-12-07T10:00:00+01:00' }, iaqi: { pm25: { v: 75 } }, attributions: [{ name: 'EEA' }] } }, 47.5, 19.0);
  eq(Math.round(s.values.pm2_5.v), 24); eq(s.values.pm10, undefined); yes(s.dist > 7 && s.dist < 8, s.dist);
  eq(await fetchWaqi('', 47, 19), null);
});
test('EFFIS: GML pontok lat lon sorrendben', () => {
  const fc = (body, n) => `<wfs:FeatureCollection xmlns:wfs="http://www.opengis.net/wfs" xmlns:gml="http://www.opengis.net/gml" xmlns:g2="http://www.opengis.net/gml/3.2" numberOfFeatures="${n}">${body}</wfs:FeatureCollection>`;
  eq(parseEffisPoints(fc('<gml:featureMember><x><gml:pos>39.17 25.89</gml:pos></x></gml:featureMember><gml:featureMember><x><g2:pos>\n -1.5   -2 </g2:pos></x></gml:featureMember>', 2)),
    [{ lat: 39.17, lon: 25.89 }, { lat: -1.5, lon: -2 }], 'any prefix, extra whitespace');
  eq(parseEffisPoints(fc('', 0)), [], 'empty collection = no burnt areas');
  let threw = false; try { parseEffisPoints(fc('<gml:featureMember><x><gml:coordinates>1,2</gml:coordinates></x></gml:featureMember>', 1)); } catch { threw = true; }
  yes(threw, 'features without readable points must fail, not read as zero');
  threw = false; try { parseEffisPoints('<ows:ExceptionReport xmlns:ows="http://www.opengis.net/ows"/>'); } catch { threw = true; }
  yes(threw, 'exception report');
});
test('vízhozam: percentilisek, kis patak kizárva', () => {
  const days = Array.from({ length: 1200 }, (_, k) => new Date(Date.UTC(2023, 0, 1) + k * 864e5).toISOString().slice(0, 10));
  const q = days.map((_, k) => 100 + (k % 100));            // 100..199
  const today = days[1195];
  const f = floodLevel(days, q.map((x, k) => k >= 1195 ? 260 : x), today);
  yes(f.median >= 148 && f.median <= 151, f.median); eq(f.level, 2);
  eq(floodLevel(days, q.map((x, k) => k >= 1195 ? 196 : x), today).level, 1);
  eq(floodLevel(days, q.map((x, k) => (k >= 1195 ? 9 : x) / 100), today).level, 0, 'median < 5');
  eq(floodLevel(days.slice(0, 300), q.slice(0, 300), today), null, 'too short');
});
test('földrengés: M4,5+ 300 km-en, M3+ 100 km-en belül', () => {
  const geo = { features: [[5.0, 19.5, 47.5], [3.2, 19.3, 47.6], [3.2, 21.5, 47.5], [4.6, 22.5, 48], [2.6, 19, 47.5]]
    .map(([mag, lon, lat]) => ({ properties: { mag, place: 'p', time: 0 }, geometry: { coordinates: [lon, lat, 10] } })) };
  eq(nearQuakes(geo, 47.5, 19.0).map(q => q.mag), [5.0, 4.6, 3.2]);
});
test('zászlók: tűz, árvíz (C), földrengés (A)', () => {
  const now = Date.parse('2026-12-07T12:00:00Z');
  const s = base({ fires: { n: 3, km: 12 }, flood: { median: 900, level: 2 }, quakes: [{ mag: 5.8, km: 120, place: 'Zagreb', time: now - 3 * 36e5 }] });
  const f = hazardFlags(s, A.rules, now);
  eq(f.map(x => [x.id, x.grade, x.sev]), [['fire', 'B', 2], ['flood', 'C', 2], ['quake', 'A', 3]]);
  yes(f[2].text.includes('M5.8, 120 km-re (Zagreb)') && f[2].text.includes('3 órája'), f[2].text);
  eq(hazardFlags(base({ flood: { median: 3, level: 2 } }), A.rules).length, 0, 'small stream');
  yes(ids(advise(s, A, R, OV).flags).includes('quake'), 'in advise');
});

test('megbízhatóság: közeli állomás óránkénti PM2,5 nélkül → ●●○, a PM2,5 modellből', () => {
  const c = confidence(base({ official: { close: true, usable: true, v: { nitrogen_dioxide: 26 }, band: null } }));
  eq(c.dots, 2); yes(c.label.includes('NO₂') && c.label.includes('modellből'), c.label);
  eq(confidence(base({ official: { close: true, usable: true, v: { pm2_5: 9 }, band: null } })).dots, 3);
  eq(confidence(base({ official: { close: true, usable: true, v: { pm2_5: 9 }, age: { pm2_5: 60 }, band: null } })).dots, 3, 'fresh');
  const old = confidence(base({ official: { close: true, usable: true, v: { pm2_5: 6 }, age: { pm2_5: 170 }, band: null } }));
  eq(old.dots, 2, '3 h old PM2.5 (UBA Berlin case)'); yes(old.label.includes('3 órás'), old.label);
  const hiv = advise(base({ official: { close: true, usable: true, v: { pm2_5: 6 }, age: { pm2_5: 170 }, band: null } }), A, R, HIV);
  yes(!hiv.conf.label.includes('modellből') && hiv.conf.label.includes('3 órás'), hiv.conf.label);
});

test('nyári időszámítás: a fix eltolású idősor valódi helyi órákká alakul', () => {
  // request made in winter (UTC+1): Open-Meteo keeps +1 h for the whole series, also after the spring change
  eq(wallClock(['2026-03-29T01:00', '2026-03-29T02:00', '2026-03-29T03:00'], 3600, 'Europe/Budapest'),
    ['2026-03-29T01:00', '2026-03-29T03:00', '2026-03-29T04:00'], 'spring: 02:00 does not exist');
  eq(wallClock(['2026-10-25T01:00', '2026-10-25T02:00', '2026-10-25T03:00'], 7200, 'Europe/Budapest'),
    ['2026-10-25T01:00', '2026-10-25T02:00', '2026-10-25T02:00'], 'autumn: 02:00 twice');
  eq(wallClock(['2026-07-01T12:00'], 32400, 'Asia/Tokyo'), ['2026-07-01T12:00'], 'no DST zone unchanged');
  eq(wallClock(['2026-07-01T12:00'], 0, 'Nem/Létező'), ['2026-07-01T12:00'], 'unknown zone: keep');
});

test('szöveg színe sötét sávon fehér', () => {
  eq(R.families.eaqi.colors.map(inkOn), ['#0b1433', '#0b1433', '#0b1433', '#0b1433', '#fff', '#fff']);
  eq(inkOn('nem szín'), '#0b1433');
});

test('vízhozam: tárolt eloszlás + friss előrejelzés ugyanazt adja', () => {
  const past = Array.from({ length: 1200 }, (_, k) => 100 + (k % 100));
  const b = floodBase(past);
  eq(floodVerdict(b, [150, 260]).level, 2);
  eq(floodVerdict(b, [null, 120]).level, 0);
  eq(floodVerdict(b, [null]), null, 'no forecast');
  eq(floodBase(past.slice(0, 500)), null, 'too short');
});

const out = document.getElementById('out');
let pass = 0;
for (const [name, fn] of T) {
  const li = document.createElement('li');
  try { await fn(); li.textContent = '✔ ' + name; li.className = 'ok'; pass++; }
  catch (e) { li.textContent = '✘ ' + name + ' — ' + e.message; li.className = 'bad'; }
  out.append(li);
}
document.getElementById('sum').textContent = `${pass}/${T.length} teszt sikeres`;
document.title = `${pass}/${T.length}`;
