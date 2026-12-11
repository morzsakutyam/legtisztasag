// "Most" view: headline, three separate source lines, grouped details.
import { nowIndex } from './sources/openmeteo.js';
import { CATALOG, GROUPS, classify, referenceText, unitOf, inkOn } from './indicators.js';
import { buildSnapshot, fadeSeries, FADE_H } from './snapshot.js';
import { advise } from './advice.js';
import { stripSvg, weekVsNormal, weekLine } from './strip.js';
import { bandFromColor, CLOSE_KM } from './sources/official.js';
import { infoBtn } from './help.js';

// where each detail group's numbers come from
const GROUP_NOTE = {
  pollutants: 'Forrás: Copernicus CAMS légminőség-modell (az Open-Meteón át) – erre a helyre számolt becslés, nem helyi mérés. A mért értékek fent, a „Mérések és modell” kártyán vannak.',
  causes: 'Forrás: Copernicus CAMS modell – becslés arra, milyen eredetű részecskék vannak most a levegőben.',
  pollen: 'Forrás: Copernicus CAMS pollenmodell (Európa).',
  weather: 'Forrás: Open-Meteo időjárás-előrejelzés (nemzeti meteorológiai szolgálatok modelljeiből).',
  water: 'Forrás: GloFAS (Copernicus) folyómodell és Open-Meteo Marine.',
  background: 'Forrás: Copernicus CAMS globális modell.'
};
const GROUP_INFO = { pollutants: 'pollutants', causes: 'cause', weather: 'inversion' };

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// what a HungaroMet station measures (from its map entry); null when unknown
const EL = { pm2_5: 'PM2,5', pm10: 'PM10', no2: 'NO₂', o3: 'O₃', so2: 'SO₂', co: 'CO', benzol: 'benzol' };
const measured = o => o?.elements?.length ? o.elements.map(e => EL[e] || e).join(', ') : null;
const noPm25 = o => !!o?.elements?.length && !o.elements.includes('pm2_5');

export const fmt =(v, dec = 0) => {
  if (v == null || !Number.isFinite(v)) return '–';
  const r = Math.round(v * 10 ** dec) / 10 ** dec;
  return (r === 0 ? 0 : r).toLocaleString('hu-HU', { maximumFractionDigits: dec, minimumFractionDigits: 0 });
};
const HIDE_WHEN_ZERO = new Set(['causes', 'pollen']);

function series(D, ind) {
  if (ind.id === 'inversion') {
    const h = D.wx?.hourly; if (!h?.temperature_850hPa) return null;
    if ((D.wx.elevation ?? 0) > 1000) return null;            // 850 hPa is too close to the ground up high
    return h.temperature_850hPa.map((t, i) => t == null || h.temperature_2m[i] == null ? null : t - h.temperature_2m[i]);
  }
  return D[ind.src]?.hourly?.[ind.id] ?? null;
}
const idxOf = (D, src) => D[src] ? nowIndex(D[src].hourly.time, D[src].offset, D[src].tz) : -1;
const valid = a => a.filter(v => v != null && Number.isFinite(v));
function stats(s, i) {
  if (!s || i < 0) return null;
  let now = s[i]; for (let k = i; now == null && k > i - 3 && k > 0; k--) now = s[k - 1];
  const past = valid(s.slice(Math.max(0, i - 23), i + 1));
  const next = valid(s.slice(i + 1, i + 25));
  return {
    now,
    avg24: past.length >= 18 ? past.reduce((a, b) => a + b, 0) / past.length : null,
    max24: next.length ? Math.max(...next) : null,
    min24: next.length ? Math.min(...next) : null
  };
}
const minutesAgo = iso => iso ? Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000)) : null;
const ago = m => m == null ? '' : m < 60 ? `${m} perce` : m < 1440 ? `${Math.round(m / 60)} órája` : `${Math.round(m / 1440)} napja`;
const chip = c => c ? `<span class="chip" style="--c:${c.color};--ink:${inkOn(c.color)}">${esc(c.text)}</span>` : '';

const GRADE_TIP = { A: 'A: hivatalos szabály vagy irányelv', B: 'B: vizsgálatok támasztják alá', C: 'C: elővigyázatosság' };
const gradeTag = g => `<span class="grade g${g}" title="${GRADE_TIP[g]}">${g}</span>`;
const actLi = a => `<li>${gradeTag(a.grade)}<span>${esc(a.text)}</span></li>`;

function stripCard(air, i, R, win, base, corr) {
  const h = air.hourly, pm = corr ? fadeSeries(h.pm2_5, corr.f, i) : h.pm2_5;
  const svg = stripSvg(h.time, pm, i, R, win);
  if (!svg) return '';
  const w = weekVsNormal(pm, i, base);
  const star = win ? `★ legtisztább 24 órán belül (7–22 h): ${esc(win.label)} h, átlag ${fmt(win.mean)} µg/m³` : '';
  return `<div class="card stripcard">
    <div class="row gap" style="justify-content:space-between"><b>PM2,5 előrejelzés · 48 óra ${infoBtn('strip')}</b><span class="mute">${star}</span></div>
    ${svg}
    <p class="week">${weekLine(w)}</p>
    <p class="mute">Modell-előrejelzés (CAMS)${corr ? `, a közeli hivatalos állomáshoz igazítva (×${fmt(corr.f, 2)}; a korrekció ${FADE_H} óra alatt elhalványul)` : ''}. A szokásos érték ugyanennek a modellnek az elmúlt évekbeli, azonos időszakra számolt átlaga.</p>
  </div>`;
}

const OFF_LABEL = { pm2_5: 'PM2,5', pm10: 'PM10', nitrogen_dioxide: 'NO₂', ozone: 'O₃', sulphur_dioxide: 'SO₂', carbon_monoxide: 'CO', benzene: 'benzol' };
const COVERED = 'Magyarország (HungaroMet), Szlovénia (ARSO), Lombardia (ARPA), Dél-Tirol (APPA Bolzano), Németország (UBA); máshol a WAQI legközelebbi állomása, ha be van állítva';

function officialLine(D, R) {
  const st = D.status.find(s => s.id === 'off'), o = D.off, wn = D.warn;
  const uv = D.uvhu?.days?.[0];
  const uvTxt = uv ? ` · UV-előrejelzés (HungaroMet, ${esc(D.uvhu.region)}, ${esc(uv.date.slice(5).replace('-', '.'))}.): max ${fmt(uv.max, 1)} – ${esc(uv.level.toLowerCase())}` : '';
  const warnTxt = (wn && !wn.none ? ` · Meteoalarm: ${wn.here.length ? '<b>figyelmeztetés van</b> erre a térségre (lent)' : 'nincs figyelmeztetés erre a térségre'}` : '') + uvTxt;
  if (!o && st?.pending) return `<span class="mute">betöltés…</span>${warnTxt}`;
  if (!o) return `<span class="mute">nem elérhető most${st?.error ? ` (${esc(st.error)})` : ''}</span>${warnTxt}`;
  if (o.none) return `<span class="mute">${o.far ? `legközelebbi állomás: ${esc(o.far.name)} (${esc(o.far.source)}), ${fmt(o.far.dist)} km – túl messze`
    : D.status.some(s => s.id === 'proxy') ? `ezen a helyen még nincs bekötött hálózat (eddig: ${COVERED})`
    : `nincs közeli állomás ebben a változatban. A magyar és német állomásokhoz és a Meteoalarm-figyelmeztetésekhez saját proxy kell (Beállítások → Proxy, leírás: worker/SETUP.md); a szlovén és olasz állomások így is működnek`}</span>${warnTxt}`;
  const parts = [];
  const meas = measured(o);
  if (o.color) {
    const i = bandFromColor(o.color, R?.families?.eaqi?.colors);
    parts.push(`index ${chip(i != null ? { color: o.color, text: R.families.eaqi.categories[i] } : { color: o.color, text: '?' })}`);
  }
  const vals = Object.keys(OFF_LABEL).filter(k => o.values?.[k]).map(k => [k, o.values[k]]);
  if (vals.length) {
    const newest = Math.max(...vals.map(([, x]) => x.t)), age = t => Math.round((Date.now() - t) / 60000);
    parts.push(vals.map(([k, x]) => {
      const note = [x.avg === '24h' ? 'napi átlag' : x.avg === '8h' ? '8 órás átlag' : '', x.note, newest - x.t > 90 * 60000 ? ago(age(x.t)) : '', x.station].filter(Boolean).join(', ');
      return `${OFF_LABEL[k]} <b>${fmt(x.v)}</b>${note ? ` <small class="mute">(${esc(note)})</small>` : ''}`;
    }).join(' · ') + ' µg/m³');
    parts.push(ago(age(newest)));
  } else if (o.color) parts.push('<span class="mute">óránkénti térkép</span>');
  if (meas) parts.push(`<span class="mute">mér: ${meas}</span>`);
  const far = o.dist > CLOSE_KM ? ` · <span class="mute">${CLOSE_KM} km-nél messzebb: tájékoztató, a tanács nem erre épül</span>` : '';
  return `<b>${esc(o.name)}</b> <span class="mute">${fmt(o.dist, 1)} km · ${esc(o.source)}</span> · ${parts.join(' · ')}${far}${warnTxt}`;
}

// Source credits with licence links, as each provider asks; the app processes all of it (filters, averages, classifies)
const ext = (href, text) => `<a href="${href}" target="_blank" rel="noopener">${text}</a>`;
function credits(D) {
  const yr = new Date(D.fetchedAt).getFullYear(), CC = ext('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0');
  const parts = [
    `Generated using Copernicus Atmosphere Monitoring Service information ${yr}`,
    `Weather and air-quality data by ${ext('https://open-meteo.com/', 'Open-Meteo.com')} (${CC})`,
    `${ext('https://sensor.community/', 'Sensor.Community')} (${ext('https://opendatacommons.org/licenses/odbl/', 'ODbL')})`];
  if (D.off?.licence) parts.push(esc(D.off.licence));
  if (D.warn && !D.warn.none) parts.push(`${ext('https://meteoalarm.org/', 'Meteoalarm')} (EUMETNET), kiadó: ${esc((D.warn.senders || []).join(', ') || 'az ország nemzeti meteorológiai szolgálata')}`);
  if (D.quake) parts.push('USGS (földrengések)');
  if (D.flood?.median >= 5) parts.push('GloFAS / Copernicus Emergency Management Service (vízhozam)');
  if (D.sea) parts.push('Open-Meteo Marine');
  if (D.fire && !D.fire.none) parts.push(`European Union, Copernicus Emergency Management Service (${ext('https://forest-fire.emergency.copernicus.eu/', 'EFFIS')}, ${CC})`);
  parts.push('helymeghatározás: © OpenStreetMap-közreműködők / Nominatim');
  return parts.join(' · ') + '. Az adatokat a Légtisztaság app szűri, átlagolja, osztályba sorolja és tanácsot számol belőlük (feldolgozott, módosított adat).';
}
// river flow only where a real river runs through the model cell (median ≥ 5 m³/s)
function riverLine(f) {
  if (!f || f.none || !(f.median >= 5)) return '';
  const lvl = f.level >= 2 ? '<b class="warn">nagyon magas</b>' : f.level >= 1 ? '<b class="warn">magas</b>' : 'szokásos tartományban';
  return `<p>Folyó vízhozama, köv. 7 nap max <b>${fmt(f.max)}</b> m³/s – ${lvl} <span class="mute">(az elmúlt 10 év napi értékeiből: medián ${fmt(f.median)}, 95. percentilis ${fmt(f.p95)}, 99. percentilis ${fmt(f.p99)} m³/s)</span></p>
    <p class="mute">GloFAS-modell (Copernicus, ~5 km-es rács, a cella ${fmt(f.cellKm, 1)} km-re): a nagy folyókat követi, kis patakokat nem. A „magas” itt empirikus napi percentilis – nem visszatérési idő (pl. „százéves árvíz”) és nem hivatalos árvízi készültségi küszöb. Árvízhez mindig a hivatalos vízügyi előrejelzés a mérvadó.</p>`;
}

export function viewNow(place, D, R, prof, A) {
  const air = D.air, iA = idxOf(D, 'air');
  const europe = !!air && valid(air.hourly.ammonia || []).length > 0;   // Europe-only variables exist
  const model = europe ? 'CAMS Európa (~10 km)' : 'CAMS globális (~45 km)';
  const pm = air ? stats(air.hourly.pm2_5, iA) : null;
  const sc = D.sc && D.sc.count ? D.sc : null;

  let hero = `<div class="card"><p>Nincs légminőség-modell adat erre a helyre.</p></div>`;
  const snap = air && R ? buildSnapshot(D, place, R, { correct: prof?.correct !== false }) : null;
  const corr = snap?.correction?.pm2_5 || null;
  if (snap && A) {
    const adv = advise(snap, A, R, prof), v = adv.verdict;
    if (v) {
      const msgs = R.families.eaqi.messages[prof.sensitive ? 'sensitive' : 'general'];
      const o = snap.official;
      const station = o ? `${o.name}, ${fmt(o.dist, 1)} km, ${o.source}` : '';
      const estimate = adv.pm.from === 'modell' && v.id === 'index';   // label from the station, number from the model
      const kind = adv.pm.from === 'szenzorok' ? 'közeli közösségi szenzorok mérése'
        : estimate ? `a címke hivatalos mérőállomásé (${station}), a szám modellbecslés`
        : adv.pm.from === 'hivatalos' || v.id === 'index' ? `hivatalos mérőállomás: ${station}`
        : corr ? `modell, a közeli állomás méréséhez igazítva (${model})`
        : `modellbecslés (${model})`;
      const gap = adv.modelGap && estimate
        ? `<p class="note">A modell most ${fmt(adv.modelGap.v)} µg/m³-t becsül („${esc(adv.modelGap.text)}”), a ${esc(o.name)} mérőállomás szerint viszont <b>${esc(v.text)}</b> a levegő. A mérés az irányadó; a lenti grafikon a modell előrejelzése, ezért ott ${adv.modelGap.worse ? 'magasabb' : 'alacsonyabb'} értékek látszhatnak.${noPm25(o) ? ` Ez az állomás PM2,5-öt nem mér (csak ${esc(measured(o))}): a címkét a legrosszabb mért anyag adja, itt valószínűleg a durvább por (PM10: fűtés, útpor) vagy a kén-dioxid (szén- és fatüzelés). Ezeket a fenti PM2,5-szám nem mutatja.` : ''}</p>` : '';
      const whyInfo = /inverzió/.test(adv.why) ? infoBtn('inversion') : /forrás/.test(adv.why) ? infoBtn('cause') : '';
      hero = `
      <div class="card hero" style="--c:${v.color};--ink:${inkOn(v.color)}">
        <div class="hero-top">
          <span class="badge">${esc(v.text)}</span>${infoBtn('verdict')}
          <span class="big${estimate ? ' est' : ''}">PM2,5${estimate ? ' <small>becslés</small>' : ''} <b>${fmt(adv.pm.v)}</b> <small>µg/m³</small> ${infoBtn('pm25')}</span>
          <span class="conf"><span class="mute">megbízhatóság</span> <span class="dots">${'●'.repeat(adv.conf.dots)}${'○'.repeat(3 - adv.conf.dots)}</span> ${esc(adv.conf.label)} ${infoBtn('conf')}</span>
        </div>
        ${gap}
        <p class="why">${esc(adv.why)}${v.id !== 'pm2_5' && v.id !== 'index' && v.i >= 2 ? ` · meghatározó: ${v.short} ${fmt(v.v)} µg/m³` : ''} ${whyInfo}</p>
        <ul class="acts">${adv.actions.map(actLi).join('')}</ul>
        ${adv.more.length ? `<details class="more"><summary>További tanácsok (${adv.more.length})</summary><ul class="acts">${adv.more.map(actLi).join('')}</ul></details>` : ''}
        <p class="mute eea">Az EEA ajánlása: ${esc(msgs[v.i])}</p>
        <p class="mute">Adat: ${esc(kind)} ${infoBtn('source')} · ${adv.level === 'ovatos' ? 'Óvatos' : 'Csak hivatalos'} tanácsok ${infoBtn('level')} · A/B/C betűk ${infoBtn('grade')}</p>
      </div>
      ${stripCard(air, iA, R, adv.window, D.base, corr)}
      ${adv.rhythm ? `<div class="card slim">${esc(adv.rhythm)}</div>` : ''}
      ${adv.flags.length ? `<div class="card flags">${adv.flags.map(f => `<div class="flag sev${f.sev}">⚑ ${esc(f.text)} ${gradeTag(f.grade)}</div>`).join('')}</div>` : ''}`;
    }
  }

  // plain average of the sources, shown on top of them for information only (the advice never uses it)
  const src = [];
  if (snap?.official?.close && snap.official.v.pm2_5 != null) src.push(['állomás', snap.official.v.pm2_5]);
  if (sc) src.push([sc.humid ? 'szenzorok (párás)' : 'szenzorok', sc.pm25]);
  if (pm?.now != null) src.push(['modell', pm.now]);
  const avgRow = src.length >= 2
    ? `<div class="avg"><span class="tag">Átlag</span> PM2,5 ≈ <b>${fmt(src.reduce((a, [, x]) => a + x, 0) / src.length)}</b> µg/m³ <span class="mute">(${src.map(([n, x]) => `${n} ${fmt(x)}`).join(' · ')}) · egyszerű átlag, csak tájékoztató – a tanács nem erre épül. A számok nem teljesen összemérhetők: más mérési mód (modell, olcsó szenzor, hivatalos műszer), más időpont és más hely.</span></div>`
    : '';

  // three separate source lines, never blended
  const lines = `
    <div class="card lines">
      <h2 class="h3">Mérések és modell ${infoBtn('lines')}</h2>
      ${avgRow}
      <div><span class="tag">Hivatalos állomás</span> ${officialLine(D, R)}</div>
      <div><span class="tag">Közösségi szenzorok</span> ${sc
        ? `PM2,5 medián <b>${fmt(sc.pm25)}</b> (${fmt(sc.pm25Min)}–${fmt(sc.pm25Max)}) µg/m³ · ${sc.count} szenzor ${sc.radiusKm} km-en belül · ${ago(minutesAgo(sc.time))}${sc.humid ? ` · <span class="warn">párás (${fmt(sc.rh)}%): az olcsó szenzorok ilyenkor túlbecsülnek</span>` : ''}`
        : `<span class="mute">${D.sc ? 'nincs kültéri szenzor 5 km-en belül' : D.status.find(s => s.id === 'sc')?.pending ? 'betöltés…' : 'nem elérhető most'}</span>`}</div>
      <div><span class="tag">Modell (becslés)</span> ${pm
        ? `PM2,5 most <b>${fmt(pm.now)}</b>${corr ? ` <span class="mute">(állomáshoz igazítva ${fmt(pm.now * corr.f)})</span>` : ''} · elmúlt 24 ó átlag ${fmt(pm.avg24)} · köv. 24 ó ${fmt(pm.min24)}–${fmt(pm.max24)} µg/m³`
        : '<span class="mute">nem elérhető</span>'}</div>
    </div>`;

  // details, grouped; an indicator with no data at this place is left out
  const blocks = GROUPS.map(([g, title]) => {
    const tiles = CATALOG.filter(ind => ind.group === g).map(ind => {
      const s = series(D, ind); if (!s || !valid(s).length) return '';
      const st = stats(s, idxOf(D, ind.src)); if (!st || st.now == null) return '';
      if (ind.id === 'sea_salt_aerosol' && st.now < 1 && (st.max24 ?? 0) < 1) return '';
      if (HIDE_WHEN_ZERO.has(g) && st.now < 0.05 && (st.max24 ?? 0) < 0.05) return '';   // nothing there now or soon
      const c = classify(ind, st.now, R);
      let { now, avg24, max24 } = st, unit = unitOf(ind, D), dec = ind.dec;
      if (ind.id === 'visibility') { now /= 1000; max24 = null; unit = 'km'; dec = 1; }
      const ref = referenceText(ind.id, R);
      const sub = [
        ind.avg24 && avg24 != null ? `24 ó átlag ${fmt(avg24, dec)}` : '',
        max24 != null ? `köv. 24 ó max ${fmt(max24, dec)}` : ''
      ].filter(Boolean).join(' · ');
      return `<div class="tile" ${c ? `style="--c:${c.color}"` : ''}>
        <div class="t-name">${esc(ind.label)}</div>
        <div class="t-val"><b>${fmt(now, dec)}</b> <small>${esc(unit)}</small> ${chip(c)}</div>
        ${sub ? `<div class="t-sub">${sub}</div>` : ''}
        ${ref ? `<div class="t-ref">${esc(ref)}</div>` : ''}
        ${ind.tags.length ? `<div class="t-tags">${ind.tags.map(t => `<span>${esc(t)}</span>`).join('')}</div>` : ''}
      </div>`;
    }).join('');
    const river = g === 'water' ? riverLine(D.flood) : '';
    const head = `<summary><h2>${title}</h2>${GROUP_INFO[g] ? infoBtn(GROUP_INFO[g]) : ''}</summary>`;
    const note = GROUP_NOTE[g] ? `<p class="mute">${GROUP_NOTE[g]}</p>` : '';
    if (river) return `<details class="card grp">${head}${tiles ? `<div class="tiles">${tiles}</div>` : ''}${river}${note}</details>`;
    if (!tiles) {
      const hasAny = CATALOG.some(ind => ind.group === g && valid(series(D, ind) || []).length);
      if (hasAny && g === 'pollen') return `<div class="card mute">Pollen: a modell szerint most és a következő 24 órában nincs a levegőben.</div>`;
      return '';
    }
    return `<details class="card grp" ${g === 'pollutants' ? 'open' : ''}>${head}<div class="tiles">${tiles}</div>${note}</details>`;
  }).join('');

  const sensorsBlock = sc ? `<details class="card grp"><summary><h2>Közeli szenzorok és állomás</h2>${infoBtn('sensors')}</summary>
    <button type="button" id="nearMapBtn">🗺️ Megmutatom térképen</button>
    <div id="nearMap" class="map" hidden></div>
    <table class="tbl"><thead><tr><th>Szenzor</th><th>Táv.</th><th>PM2,5</th><th>PM10</th><th>Mikor</th></tr></thead><tbody>
    ${D.sc.sensors.slice(0, 12).map(s => `<tr><td>#${s.id} <small class="mute">${esc(s.type || '')}</small></td><td>${fmt(s.dist, 1)} km</td><td>${fmt(s.pm25)}</td><td>${fmt(s.pm10)}</td><td>${ago(minutesAgo(s.time.replace(' ', 'T') + 'Z'))}</td></tr>`).join('')}
    </tbody></table><p class="mute">Sensor.Community (ODbL). Olcsó optikai szenzorok: a trendet jól mutatják, az abszolút értéket párás időben túlbecsülik.</p></details>` : '';

  const srcBlock = `<details class="card grp"><summary><h2>Adatforrások</h2>${infoBtn('sources')}</summary>
    <ul class="src">${D.status.map(s => s.pending ? `<li><span class="mute">◌</span> ${esc(s.name)} <small class="mute">betöltés…</small></li>`
      : `<li><span class="${s.ok ? 'ok' : 'bad'}">${s.ok ? '●' : '○'}</span> ${esc(s.name)} ${s.ok ? `<small class="mute">${s.ms != null ? `${s.ms} ms` : 'itt nincs adat (nem érintett)'}</small>` : `<small class="bad">${esc(s.error || 'hiba')}</small>`}</li>`).join('')}</ul>
    <p class="mute">${air ? `Modellrács: ${fmt(air.gridLat, 2)}, ${fmt(air.gridLon, 2)} · ${esc(model)} · időzóna ${esc(air.tz)}` : ''}${D.wx ? ` · tengerszint feletti magasság ${fmt(D.wx.elevation)} m` : ''}</p>
    <p class="mute">Lekérve: ${new Date(D.fetchedAt).toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit' })}${D.cached ? ' (gyorsítótárból)' : ''}. Adatok: ${credits(D)}</p>
    <button type="button" id="refresh">Frissítés</button></details>`;

  const when = new Date(D.fetchedAt).toLocaleString('hu-HU', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  const stale = D.stale ? `<div class="card warnbox" role="status">Nincs friss adat (offline vagy a modell nem elérhető). Ez az utolsó ezen az eszközön tárolt állapot: ${esc(when)}. Az előrejelzés innen számolva, a „most” azóta változhatott.</div>` : '';
  const pending = D.status.filter(s => s.pending).length;
  const loadingNote = pending ? `<div class="card slim mute" role="status">Még ${pending} forrás töltődik (állomás, figyelmeztetések stb.)…</div>` : '';
  return `<div class="placehead"><h2>${esc(place.name)}</h2><span class="mute">${esc(place.label || '')}</span></div>
    ${stale}${loadingNote}${hero}${lines}${blocks}${sensorsBlock}${srcBlock}`;
}
