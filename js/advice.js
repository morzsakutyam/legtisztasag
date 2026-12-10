// Advice engine: pure functions only (no DOM, no fetch), so every rule can be unit-tested.
// Input: a snapshot (see snapshot.js), rules/advice.json (A), rules/thresholds.json (R), the profile.
import { classify } from './indicators.js';
import { CORR_MAX_AGE_MIN, runHours } from './snapshot.js';
import { POLLEN } from './texts.hu.js';

const ok = v => v != null && Number.isFinite(v);
const fill = (t, o) => t.replace(/\{(\w+)\}/g, (_, k) => o[k] ?? '');
const r0 = v => Math.round(v);
const EAQI_IDS = ['pm2_5', 'pm10', 'nitrogen_dioxide', 'ozone', 'sulphur_dioxide'];
const SHORT = { pm2_5: 'PM2,5', pm10: 'PM10', nitrogen_dioxide: 'NO₂', ozone: 'O₃', sulphur_dioxide: 'SO₂' };
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;

/* ---------- sources and confidence ---------- */
export function sensorsUsable(s) { return !!s && s.count >= 3 && !s.humid && ok(s.pm25); }
export function disagree(a, b) { const d = Math.abs(a - b); return d > 10 && d / Math.max(a, b) > 0.5; }

// a reference station close by with fresh data (see snapshot.officialSnap)
export const closeOfficial = snap => snap.official?.close && snap.official.usable ? snap.official : null;

export function confidence(snap) {
  const o = closeOfficial(snap);
  if (o) {
    // full confidence only when the station gives what the headline shows: hourly PM2.5 or its own index
    if (o.estimate && ok(o.v.pm2_5)) return { dots: 2, label: 'közeli WAQI-állomás (indexből visszaszámolt érték)' };
    // a PM2.5 reading older than the correction window does not steer the headline number, so it cannot earn ●●●
    const pmFresh = ok(o.v.pm2_5) && !(o.age?.pm2_5 > CORR_MAX_AGE_MIN);
    if (pmFresh || o.band != null) return { dots: 3, label: 'közeli hivatalos mérés' };
    if (ok(o.v.pm2_5)) return { dots: 2, label: `közeli állomás (PM2,5 ${Math.round(o.age.pm2_5 / 60)} órás adat), a szám modellből` };
    const has = Object.keys(o.v).filter(k => ok(o.v[k])).map(k => SHORT[k] || (k === 'carbon_monoxide' ? 'CO' : k)).join(', ');
    return { dots: 2, label: `közeli állomás (${has}), a PM2,5 modellből` };
  }
  const s = snap.sensors, m = snap.v.pm2_5;
  const res = snap.europe === false ? ' · durva globális modell' : '';
  if (!s) return { dots: 1, label: 'csak modell' + res };
  if (s.humid) return { dots: 1, label: 'csak modell (a szenzorok párásak)' + res };
  if (s.count < 3) return { dots: 1, label: 'csak modell (kevés szenzor)' + res };
  if (!ok(m)) return { dots: 1, label: 'csak közeli szenzorok (a modell nem elérhető)' };
  if (ok(m) && disagree(s.pm25, m)) return { dots: 1, label: 'a források eltérnek' };
  return { dots: 2, label: 'helyi szenzorjel + modell' };
}

// Óvatos: when usable nearby sensors read higher than the model, act on the worse value.
// Hivatalos: a close official station replaces the model. Óvatos: the worst of model, usable sensors, station.
// A close station that gives only an overall index (HungaroMet): that measurement outranks the model, so in Óvatos
// only usable sensors (also measurements) may stand for the PM2.5 number; the model value is then shown as an estimate.
export function pmForAdvice(snap, prof) {
  const m = snap.v.pm2_5, s = snap.sensors, o = closeOfficial(snap), opm = o?.v.pm2_5;
  if (prof.level === 'hivatalos') return ok(opm) ? { v: opm, from: 'hivatalos' } : { v: m, from: 'modell' };
  if (o && o.band != null && !ok(opm)) return sensorsUsable(s) ? { v: s.pm25, from: 'szenzorok' } : { v: m, from: 'modell' };
  let best = { v: m, from: 'modell' };
  if (sensorsUsable(s) && (!ok(m) || s.pm25 > m)) best = { v: s.pm25, from: 'szenzorok' };   // also when the model is down
  if (ok(opm) && (!ok(best.v) || opm >= best.v)) best = { v: opm, from: 'hivatalos' };
  return best;
}

/* ---------- verdict and why ---------- */
export function verdict(snap, R, pm25, lvl = 'ovatos', pmFrom = 'modell') {
  const o = closeOfficial(snap);
  const indexOnly = o && o.band != null;
  let worst = null;
  for (const id of EAQI_IDS) {
    // a station index covers what the station measures: the model's estimates do not override it
    if (indexOnly && (id !== 'pm2_5' || pmFrom === 'modell')) continue;
    let v = id === 'pm2_5' ? pm25 : snap.v[id];
    const ov = o?.v[id];
    if (id !== 'pm2_5' && ok(ov)) v = lvl === 'hivatalos' || !ok(v) ? ov : Math.max(v, ov);
    if (!ok(v)) continue;
    const c = classify({ id, cls: 'eaqi' }, v, R);
    if (c && (!worst || c.i > worst.i)) worst = { ...c, id, v, short: SHORT[id] };
  }
  // an official overall index (HungaroMet colour): replaces the model in both levels; in Óvatos measured sensors may raise it
  if (indexOnly) {
    const F = R.families.eaqi, b = { i: o.band, color: F.colors[o.band], text: F.categories[o.band], id: 'index', v: null, short: `${o.source}-index` };
    if (lvl === 'hivatalos' || !worst || b.i >= worst.i) worst = b;
  }
  return worst;
}

/* ---------- official weather warnings (Meteoalarm) ---------- */
export function warningFlags(warnings, W, tz, now = Date.now()) {
  const f = new Intl.DateTimeFormat('hu-HU', { timeZone: tz || 'Europe/Budapest', weekday: 'short', hour: '2-digit', minute: '2-digit' });
  const when = (a, b) => (Date.parse(a) <= now ? 'most' : f.format(new Date(a))) + ' – ' + f.format(new Date(b));
  const seen = new Map();   // one flag per type and level
  for (const w of warnings || []) {
    const type = String(w.type || '').toLowerCase(), k = type + w.level;
    const prev = seen.get(k);
    if (!prev) seen.set(k, { ...w, type, areas: [...(w.areas || [])] });
    else {
      if (w.onset < prev.onset) prev.onset = w.onset;
      if (w.expires > prev.expires) prev.expires = w.expires;
      for (const a of w.areas || []) if (!prev.areas.some(b => b.desc === a.desc)) prev.areas.push(a);   // union of areas
    }
  }
  return [...seen.values()].map(w => ({ id: 'warning', grade: W.grade, sev: Math.min(3, w.level - 1),
    text: fill(W.flag, { color: W.colors[w.color] || w.color, type: W.types[w.type] || w.event, area: (w.areas || []).map(a => a.desc).join(', '), when: when(w.onset, w.expires) }) }));
}

/* ---------- Hungarian smog-alert conditions (4/2011 VM, Annex 3), model estimate ---------- */
export function smogFlags(snap, S) {
  const out = [], [y, t, n] = snap.dailyPm10 || [];
  // a stage needs the forecast to show no improvement: an unknown tomorrow does not count as "no improvement"
  const stage = lim => ok(y) && ok(t) && ok(n) && y >= lim && t >= lim && n >= lim;
  if (ok(t) && t >= S.pm10Info) {
    const l = stage(S.pm10Alert) ? S.lvlAlert : stage(S.pm10Info) ? S.lvlInfo : S.lvlToday;
    out.push({ id: 'smog', grade: S.grade, sev: 2, text: fill(S.flag, { v: r0(t), lvl: l }) + (ok(n) ? '' : S.noForecast) });
  }
  for (const [id, [info, alert]] of Object.entries(S.gas || {})) {
    const v = snap.sustained?.[id];
    const long = runHours(snap.series?.[id], snap.nowI, info) > 72;   // alternative alert route: > 72 h above the information level
    if (!(ok(v) && v >= info) && !long) continue;
    const lvl = (ok(v) && v >= alert) || long ? S.lvlAlert : S.lvlInfo;
    out.push({ id: 'smog', grade: S.grade, sev: 2, text: fill(S.gasFlag, { name: S.names[id], v: r0(ok(v) ? v : info), lvl }) + (long ? S.long72 : '') });
  }
  return out;
}

/* ---------- fires, river flow, earthquakes ---------- */
export function hazardFlags(snap, X, now = Date.now()) {
  const out = [];
  if (X.fire && snap.fires) out.push({ id: 'fire', grade: X.fire.grade, sev: snap.fires.km <= 15 ? 2 : 1, text: fill(X.fire.flag, { km: r0(snap.fires.km), n: snap.fires.n }) });
  const f = snap.flood;
  if (X.flood && f && f.median >= X.flood.minMedian && f.level >= 1)
    out.push({ id: 'flood', grade: X.flood.grade, sev: f.level, text: X.flood[f.level >= 2 ? 'flag2' : 'flag1'] });
  if (X.quake) for (const q of (snap.quakes || []).slice(0, 2)) {
    const h = Math.max(1, Math.round((now - q.time) / 36e5));
    out.push({ id: 'quake', grade: X.quake.grade, sev: q.mag >= 5.5 && q.km <= 150 ? 3 : q.mag >= 4.5 ? 2 : 1,
      text: fill(X.quake.flag, { when: `${h} órája`, mag: q.mag.toFixed(1), km: r0(q.km), place: q.place || '–' }) });
  }
  return out;
}

export function whyLine(snap, worst) {
  if (!worst) return '';
  const c = snap.causes || {}, pm25 = snap.v.pm2_5, pm10 = snap.v.pm10, w = snap.wx || {};
  let main;
  if (worst.i <= 1) main = 'nincs jelentős szennyező';
  else if (c.pm10_wildfires >= 10) main = 'erdőtűzfüst';
  else if (c.dust >= 20 && pm10 && c.dust / pm10 >= 0.3) main = 'szaharai por';
  else if (worst.id === 'pm2_5' || worst.id === 'pm10') {
    if (c.residential_elementary_carbon >= 1.5 || (pm25 && c.pm2_5_total_organic_matter / pm25 >= 0.45)) main = 'valószínű forrás: fűtés füstje (modellbecslés)';
    else if (pm25 && c.secondary_inorganic_aerosol / pm25 >= 0.4) main = 'valószínű forrás: messziről érkező szennyezés';
    else main = 'szálló por';
  } else main = { ozone: 'ózon (napsütés, hőség)', nitrogen_dioxide: 'valószínű forrás: közlekedés (NO₂)', sulphur_dioxide: 'kén-dioxid (ipar, fűtés)', index: 'a közeli hivatalos mérőállomás szerint' }[worst.id];
  const parts = [main];
  if (worst.i >= 2 && ((ok(w.blh) && w.blh < 300) || (ok(w.inv) && w.inv > -3))) parts.push('áll a levegő (inverzió)');
  else if (ok(w.wind) && w.wind >= 25) parts.push('az erős szél átszellőzteti');
  const f = (snap.fc?.pm2_5 || []).slice(1, 7).filter(ok);
  if (ok(pm25) && f.length) {
    const hi = Math.max(...f), lo = Math.min(...f);
    if (hi >= pm25 * 1.3 && hi - pm25 >= 10) parts.push('a következő órákban romlik');
    else if (lo <= pm25 * 0.7 && pm25 - lo >= 10) parts.push('a következő órákban javul');
  }
  return cap(parts.join(' · '));
}

/* ---------- cleanest window ---------- */
// lowest mean over `len` hours inside waking hours [from, to); k = offset from now
export function cleanestWindow(times, vals, from = 7, to = 22, len = 2) {
  let best = null;
  for (let k = 0; k + len <= vals.length && k + len <= times.length; k++) {
    const h = +times[k].slice(11, 13);
    if (h < from || h + len > to) continue;
    const seg = vals.slice(k, k + len); if (!seg.every(ok)) continue;
    const m = seg.reduce((a, b) => a + b, 0) / len;
    if (!best || m < best.mean - 0.5) best = { k, start: h, end: (h + len) % 24, mean: m, day: times[k].slice(0, 10) };
  }
  if (best) best.label = (best.day !== times[0].slice(0, 10) ? 'holnap ' : '') + `${best.start}–${best.end}`;
  return best;
}

/* ---------- heat stage ---------- */
export function heatStage(means, H) {
  const run = t => { let n = 0; for (const v of means) { if (ok(v) && v >= t) n++; else break; } return n; };
  if (run(H.stage3) >= H.days) return { stage: 3, t: H.stage3 };
  if (run(H.stage2) >= H.days) return { stage: 2, t: H.stage2 };
  return null;
}

/* ---------- the engine ---------- */
export function advise(snap, A, R, prof) {
  const X = A.rules, lvl = prof.level === 'hivatalos' ? 'hivatalos' : 'ovatos';
  const shows = l => l === 'both' || l === lvl;
  const pm = pmForAdvice(snap, prof);
  const worst = verdict(snap, R, pm.v, lvl, pm.from);
  // with a station index the model's PM2.5 is only an estimate: it does not trigger the mask advice
  const pmAct = pm.from === 'modell' && closeOfficial(snap)?.band != null ? null : pm.v;
  const band = worst?.i ?? 0;
  const sens = !!prof.sensitive;
  const c = snap.causes || {}, w = snap.wx || {};
  const smoke = ok(c.pm10_wildfires) && c.pm10_wildfires >= X.smoke.pm10Wildfire;
  const dust = ok(c.dust) && c.dust >= X.dust.dust && ok(snap.v.pm10) && c.dust / snap.v.pm10 >= X.dust.share;
  const win = snap.times && snap.fc?.pm2_5 ? cleanestWindow(snap.times, snap.fc.pm2_5) : null;
  const actions = [], flags = [];
  const act = (id, grade, prio, text) => actions.push({ id, grade, prio, text });
  const flag = (id, grade, text, sev = 1) => flags.push({ id, grade, text, sev });

  // airing: never skipped, only timed
  {
    const R0 = X.airing, t = w.temp;
    const min = (R0.purgeMinutes.find(([lo, hi]) => ok(t) && t >= lo && t < hi) || [0, 0, '5–10'])[2];
    const now = snap.v.pm2_5;
    if (win && win.k > 0 && ok(now) && win.mean <= now * (1 - R0.waitIfBetterBy) && now - win.mean >= R0.minGain)
      act('airing', R0.grade, 90, fill(R0.textLater, { win: win.label, min: min.split('–')[0] }));
    else act('airing', R0.grade, 90, fill(R0.textNow, { min }));
  }
  const target = X.airing.dailyTarget[String(Math.min(2, prof.people ?? 2))];
  const rhythm = target ? fill(X.airing.rhythm, { n: target, win: win ? win.label : '–' }) : null;

  // FFP2
  if (lvl === 'ovatos' && ((ok(pmAct) && pmAct >= X.ffp2.ovatos.pm25) || smoke || dust))
    act('ffp2', X.ffp2.ovatos.grade, 80, fill(X.ffp2.ovatos.text, { mins: X.ffp2.ovatos.outdoorMinutes }));
  if (lvl === 'hivatalos' && (smoke || dust) && band >= X.ffp2.hivatalos.minBand)
    act('ffp2', X.ffp2.hivatalos.grade, 80, X.ffp2.hivatalos.text);

  // stay in + purifier
  if (shows(X.indoors.level) && (band >= (sens ? X.indoors.minBandSensitive : X.indoors.minBand) || smoke || dust))
    act('indoors', X.indoors.grade, 85, X.indoors.text);

  // exercise timing
  if (shows(X.exercise.level) && band >= (sens ? X.exercise.minBandSensitive : X.exercise.minBand))
    act('exercise', X.exercise.grade, 70, fill(X.exercise.text, { win: win ? win.label : '–' }));

  // main roads
  if (shows(X.roads.level) && ok(snap.v.nitrogen_dioxide) && snap.v.nitrogen_dioxide >= X.roads.no2)
    act('roads', X.roads.grade, 40, X.roads.text);

  // ozone
  const o3max = Math.max(...(snap.fc?.ozone || []).filter(ok), -1);
  if (shows(X.ozone.level) && o3max >= X.ozone.o3) act('ozone', X.ozone.grade, 60, fill(X.ozone.text, { max: r0(o3max) }));

  // pollen: the species the person marked, or all when none is marked
  const wanted = prof.pollen?.length ? prof.pollen : Object.keys(POLLEN);
  const high = [];
  for (const id of wanted) {
    const v = snap.pollen?.[id]; if (!ok(v)) continue;
    const cl = classify({ id, cls: 'pollen' }, v, R);
    if (cl?.i >= X.pollen.minClassIndex) high.push({ id, cl });
  }
  if (high.length) {
    high.sort((a, b) => b.cl.i - a.cl.i);
    const names = cap(high.map(h => POLLEN[h.id]).join(', ')), cls = high[0].cl.text;
    const P0 = X.pollen[lvl];
    if (lvl === 'ovatos') act('pollen', P0.grade, prof.pollen?.length ? 75 : 65, fill(P0.text, { names, cls }));
    else flag('pollen', P0.grade, fill(P0.text, { names, cls }));
  }

  // heat
  const hs = heatStage(w.dailyMeans || [], X.heat);
  if (hs) {
    flag('heat', X.heat.grade, fill(X.heat.flag, { t: hs.t, d: X.heat.days, stage: hs.stage }), 2);
    act('heat', X.heat.grade, 75, X.heat.text);
  }
  // cold
  if (ok(w.apparentMin) && w.apparentMin <= X.cold.apparent) flag('cold', X.cold.grade, fill(X.cold.flag, { t: r0(w.apparentMin) }));

  // UV
  // UV: the official forecast where there is one (Hivatalos), the higher of official and model (Óvatos)
  const uvo = snap.uvOfficial?.max;
  const uvMax = ok(uvo) ? (lvl === 'hivatalos' || !ok(snap.uvMax) ? uvo : Math.max(uvo, snap.uvMax)) : snap.uvMax;
  if (ok(uvMax) && uvMax >= X.uv.min) {
    const cl = classify({ id: 'uv_index', cls: 'uv' }, uvMax, R);
    act('uv', X.uv.grade, uvMax >= X.uv.high ? 55 : 30, fill(X.uv.text, { uv: r0(uvMax), cls: cl?.text }));
  }

  // Hungarian smog-alert conditions (estimate; only for Hungarian places)
  const hu = snap.cc === 'HU' || snap.tz === 'Europe/Budapest';
  // PM10: 2 consecutive days above the level and no improvement expected the next day (whole-day means)
  if (hu) flags.push(...smogFlags(snap, X.smog));
  // EU information thresholds (estimate from the model)
  const eu = [];
  if (ok(snap.avg24.pm2_5) && snap.avg24.pm2_5 > 50) eu.push(`PM2,5 24 ó átlag ${r0(snap.avg24.pm2_5)}`);
  if (ok(snap.avg24.pm10) && snap.avg24.pm10 > 90) eu.push(`PM10 24 ó átlag ${r0(snap.avg24.pm10)}`);
  if (ok(snap.v.ozone) && snap.v.ozone > 180) eu.push(`O₃ ${r0(snap.v.ozone)}`);
  if (ok(snap.v.nitrogen_dioxide) && snap.v.nitrogen_dioxide > 150) eu.push(`NO₂ ${r0(snap.v.nitrogen_dioxide)}`);
  if (ok(snap.v.sulphur_dioxide) && snap.v.sulphur_dioxide > 275) eu.push(`SO₂ ${r0(snap.v.sulphur_dioxide)}`);
  // EU 2024/2881 applies from its effective date; before that the flag says so
  const euFrom = R?.families?.eu2024?.effectiveDate;
  const notYet = euFrom && new Date().toISOString().slice(0, 10) < euFrom ? ` (az irányelv ${euFrom.replace(/-/g, '. ')}.-tól alkalmazandó)` : '';
  if (eu.length) flag('euInfo', X.euInfo.grade, fill(X.euInfo.flag, { what: eu.join(', ') }) + notYet, 2);

  if (smoke) flag('smoke', X.smoke.grade, fill(X.smoke.flag, { v: r0(c.pm10_wildfires) }), 2);
  if (dust) flag('dust', X.dust.grade, fill(X.dust.flag, { v: r0(c.dust) }), 2);
  if ((ok(w.blh) && w.blh < X.inversion.blh) || (ok(w.inv) && w.inv > X.inversion.inv)) flag('inversion', X.inversion.grade, X.inversion.flag);
  if (snap.sensors?.humid) flag('humidSensors', X.humidSensors.grade, X.humidSensors.flag);
  if (shows(X.stormAsthma.level) && ok(w.capeMax) && w.capeMax >= X.stormAsthma.cape && (snap.pollen?.grass_pollen ?? 0) >= X.stormAsthma.grass)
    flag('stormAsthma', X.stormAsthma.grade, X.stormAsthma.flag, 2);

  if (X.warnings && snap.warnings?.length) flags.push(...warningFlags(snap.warnings, X.warnings, snap.tz));
  flags.push(...hazardFlags(snap, X));

  // the station reads clearly better than the model Óvatos acted on: say so instead of "●●● official"
  let conf = confidence(snap);
  const o = closeOfficial(snap);
  // Hivatalos shows the station's own (older) value, not the model: describe that instead
  if (o && lvl === 'hivatalos' && conf.dots === 2 && ok(o.v.pm2_5) && !o.estimate)
    conf = { dots: 2, label: `közeli hivatalos mérés, de ${Math.round(o.age.pm2_5 / 60)} órás` };
  if (o && worst && lvl === 'ovatos' && o.band == null) {
    const ow = verdict({ ...snap, v: {} }, R, o.v.pm2_5, 'hivatalos', 'hivatalos');
    if (ow && worst.i - ow.i >= 2) conf = { dots: 2, label: `a modell rosszabbat becsül, mint amit a közeli állomás mér (${ow.text}); Óvatos módban a rosszabbat mutatom` };
  }
  // model far from the station index: say it, the headline follows the measurement
  let modelGap = null;
  if (o && o.band != null && ok(snap.v.pm2_5)) {
    const mc = classify({ id: 'pm2_5', cls: 'eaqi' }, snap.v.pm2_5, R);
    if (mc && Math.abs(mc.i - o.band) >= 1) modelGap = { v: snap.v.pm2_5, text: mc.text, worse: mc.i > o.band };
  }

  actions.sort((a, b) => b.prio - a.prio);
  flags.sort((a, b) => b.sev - a.sev);
  return {
    level: lvl, verdict: worst, why: whyLine(snap, worst), conf, pm, modelGap,
    actions: actions.slice(0, 3), more: actions.slice(3), flags, rhythm, window: win
  };
}
