import { loadProfile, saveProfile, samePlace } from './store.js';
import { search, reverse } from './geo.js';
import { T, POLLEN } from './texts.hu.js';
import { loadPlace, offlineCopy } from './data.js';
import { viewNow } from './now.js';
import { compareRow, viewCompare } from './compare.js';
import { DEFAULT_PROXY, proxyBase, fetchProxyHealth } from './proxy.js';
import { INFO, INSTALL, infoBtn, startTour, platform, isInstalled } from './help.js';
import { classify } from './indicators.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let P = loadProfile();
let RULES = null, ADVICE = null;
let candidates = [], selected = -1, map = null, marker = null, searchCtl = null;

/* ---------- theme ---------- */
function applyTheme() {
  if (P.theme === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = P.theme;
}

/* ---------- header ---------- */
function renderHeader() {
  $('placeName').textContent = P.place ? P.place.name : T.choosePlace;
  $('favs').innerHTML = P.favourites.map((f, i) =>
    `<button role="listitem" data-fav="${i}" aria-pressed="${samePlace(f, P.place) ? 'true' : 'false'}">${esc(f.name)}</button>`).join('');
}
$('favs').addEventListener('click', e => {
  const b = e.target.closest('[data-fav]'); if (!b) return;
  setPlace(P.favourites[+b.dataset.fav], false);
});

function setPlace(pl, addFav) {
  P.place = pl;
  if (addFav && !P.favourites.some(f => samePlace(f, pl))) P.favourites.push(pl);
  saveProfile(P); renderAll();
}

/* ---------- tabs ---------- */
function showTab(name) {
  document.querySelectorAll('.tabs button').forEach(x => {
    if (x.dataset.tab === name) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current');
  });
  document.querySelectorAll('.tab').forEach(s => { s.hidden = s.id !== 'tab-' + name; });
  window.scrollTo(0, 0);
  if (name === 'compare') renderCompare();
}
document.querySelector('.tabs').addEventListener('click', e => {
  const b = e.target.closest('[data-tab]'); if (b) showTab(b.dataset.tab);
});

/* ---------- Most ---------- */
let nowCtl = null, nowData = null, nowLoading = null;
async function renderNow(force = false) {
  if (!P.place) { $('nowBody').innerHTML = `<div class="card"><p>${T.noPlace}</p></div>`; return; }
  const p = P.place;
  if (!force && nowData && samePlace(nowData.place, p)) { $('nowBody').innerHTML = viewNow(p, nowData.D, RULES, P, ADVICE); maybeTour(); return; }
  if (!force && nowLoading && samePlace(nowLoading, p)) return;   // already loading this place; it renders with the latest rules
  nowCtl?.abort(); nowCtl = new AbortController(); nowLoading = p;
  const ctl = nowCtl;
  $('nowBody').innerHTML = `<div class="placehead"><h2>${esc(p.name)}</h2></div><div class="card mute" role="status">Adatok betöltése…</div>`;
  try {
    const onPartial = d => { if (ctl === nowCtl) $('nowBody').innerHTML = viewNow(p, d, RULES, P, ADVICE); };
    const D = await loadPlace(p, { force, signal: ctl.signal, profile: P, onPartial });
    if (ctl !== nowCtl) return;
    nowData = { place: p, D };
    $('nowBody').innerHTML = viewNow(p, D, RULES, P, ADVICE);
    maybeTour();
  } catch (err) {
    if (err.name === 'AbortError') return;
    const last = offlineCopy(p);
    $('nowBody').innerHTML = last ? viewNow(p, last, RULES, P, ADVICE) : `<div class="card"><p>${T.offline}</p></div>`;
  } finally {
    if (ctl === nowCtl) nowLoading = null;
  }
}
$('nowBody').addEventListener('click', e => {
  if (e.target.id === 'refresh') renderNow(true);
  if (e.target.id === 'nearMapBtn') nearMap();
});

// first start: once the first place's data is on screen, show the guided tour
const TOUR_KEY = 'lt_tour_seen';
function maybeTour() {
  if (localStorage.getItem(TOUR_KEY) || !document.querySelector('#tab-now:not([hidden]) .hero') || dlg.open) return;
  localStorage.setItem(TOUR_KEY, '1');
  setTimeout(() => startTour(), 600);
}
$('helpBtn').onclick = () => { showTab('now'); startTour(); };

/* ---------- (i) explanations ---------- */
function showInfo([t, x]) {
  $('infoTitle').textContent = t; $('infoText').innerHTML = x;   // texts are our own (help.js), never data
  $('infoDlg').showModal();
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-info]'); if (!b) return;
  e.preventDefault(); e.stopPropagation();   // inside a <summary> it must not fold the group
  showInfo(INFO[b.dataset.info] || ['', '']);
}, true);

/* ---------- "put it on the home screen" card ---------- */
const INSTALL_HIDE = 'lt_install_hide';
let installEvt = null;   // Chrome/Edge/Android: the browser's own install prompt, when it offers one
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; renderInstall(); });
addEventListener('appinstalled', () => { installEvt = null; localStorage.setItem(INSTALL_HIDE, '1'); renderInstall(); });
function showInstallHelp() {
  const pf = platform(), others = Object.keys(INSTALL).filter(k => k !== pf);
  const [t, x] = INSTALL[pf];
  showInfo([`Kitétel a kezdőképernyőre`, `<p><b>${t}</b></p>${x}<details><summary>Másik eszközön</summary>${others.map(k => `<p><b>${INSTALL[k][0]}</b></p>${INSTALL[k][1]}`).join('')}</details>`]);
}
// Links opened inside Messenger, Facebook, Instagram, Viber… run in that app's own small browser, which
// often forgets everything once closed. Settings live only in the browser, so say so and point to the real one.
const IN_APP = /FBAN|FBAV|FB_IAB|FBIOS|Messenger|Instagram|Line\/|Viber|GSA\/|Snapchat|TikTok|musical_ly|LinkedInApp|Twitter/i.test(navigator.userAgent);
const STORAGE_OK = (() => { try { localStorage.setItem('lt_probe', '1'); localStorage.removeItem('lt_probe'); return true; } catch { return false; } })();
// ask the browser not to clear our storage on its own (Chrome/Android honour it; harmless elsewhere)
navigator.storage?.persist?.().catch(() => {});
function renderInstall() {
  const c = $('installCard');
  if (!isInstalled() && (IN_APP || !STORAGE_OK)) {
    const ios = platform().startsWith('ios');
    c.hidden = false;
    c.innerHTML = `<p><b>⚠️ Itt a beállításaid és kedvenceid nem maradnak meg.</b> ${IN_APP
      ? `Ezt a linket egy alkalmazás (pl. Messenger) beépített böngészőjében nyitottad meg, ami bezáráskor mindent elfelejt. Nyisd meg a ${ios ? 'Safariban' : 'Chrome-ban'}: a jobb felső <b>⋯</b> (vagy Megosztás) menüben <b>„Megnyitás ${ios ? 'Safariban' : 'böngészőben'}”</b> (Open in ${ios ? 'Safari' : 'browser'}), és onnan tedd ki a kezdőképernyőre.`
      : 'A böngésző nem engedi az adatok mentését (pl. privát lap). Nyisd meg egy normál lapon, és tedd ki a kezdőképernyőre.'}</p>
      <div class="row gap"><button type="button" class="pri" id="copyLink">Link másolása</button></div>`;
    return;
  }
  if (isInstalled() || localStorage.getItem(INSTALL_HIDE)) { c.hidden = true; return; }
  c.hidden = false;
  c.innerHTML = `<p><b>📲 Tedd ki a kezdőképernyőre</b> – egy koppintással nyílik, mint egy app, a beállításaid és kedvenceid biztosan megmaradnak, és net nélkül is mutatja az utoljára betöltött adatokat.</p>
    <div class="row gap">${installEvt ? '<button type="button" class="pri" id="installNow">Telepítés</button>' : ''}
    <button type="button" ${installEvt ? '' : 'class="pri"'} id="installHow">Megmutatom, hogyan</button>
    <button type="button" class="ghost" id="installLater">Most nem</button></div>`;
}
$('installCard').addEventListener('click', async e => {
  if (e.target.id === 'installHow') showInstallHelp();
  if (e.target.id === 'copyLink') {
    const ok = await navigator.clipboard?.writeText(location.origin + location.pathname).then(() => true, () => false);
    e.target.textContent = ok ? 'Kimásolva ✓ – illeszd be a böngészőbe' : location.origin + location.pathname;
  }
  if (e.target.id === 'installLater') { localStorage.setItem(INSTALL_HIDE, '1'); renderInstall(); }
  if (e.target.id === 'installNow' && installEvt) {
    installEvt.prompt();
    const r = await installEvt.userChoice.catch(() => null);
    installEvt = null; if (r?.outcome === 'accepted') localStorage.setItem(INSTALL_HIDE, '1');
    renderInstall();
  }
});

/* ---------- nearby sensors and station on a map ---------- */
async function nearMap() {
  const D = nowData?.D, p = P.place; if (!D || !p) return;
  const box = $('nearMap'); box.hidden = false; $('nearMapBtn').hidden = true;
  try {
    await loadLeaflet();
    const m = L.map(box, { zoomControl: true });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> közreműködők' }).addTo(m);
    const pts = [[p.lat, p.lon]];
    L.marker([p.lat, p.lon]).addTo(m).bindPopup(esc(p.name));
    const col = v => classify({ id: 'pm2_5', cls: 'eaqi' }, v, RULES)?.color || '#3b4fd8';
    for (const s of D.sc?.sensors || []) {
      if (!Number.isFinite(s.lat) || !Number.isFinite(s.pm25)) continue;
      L.circleMarker([s.lat, s.lon], { radius: 8, color: '#222', weight: 1, fillColor: col(s.pm25), fillOpacity: 0.9 })
        .addTo(m).bindPopup(`Szenzor #${esc(s.id)}<br>PM2,5: <b>${Math.round(s.pm25)}</b> µg/m³<br>${s.dist.toFixed(1)} km`);
      pts.push([s.lat, s.lon]);
    }
    const o = D.off;
    if (o && !o.none && Number.isFinite(o.lat)) {
      L.marker([o.lat, o.lon], { icon: L.divIcon({ className: 'stmark', html: '★', iconSize: [26, 26] }) })
        .addTo(m).bindPopup(`Hivatalos állomás: <b>${esc(o.name)}</b><br>${esc(o.source)}, ${o.dist.toFixed(1)} km`);
      pts.push([o.lat, o.lon]);
    }
    m.fitBounds(pts, { padding: [24, 24], maxZoom: 14 });
    setTimeout(() => m.invalidateSize(), 60);
  } catch { box.hidden = true; $('nearMapBtn').hidden = false; }
}

/* ---------- Összehasonlítás ---------- */
// loads only while the tab is open; 3 places at a time; data kept 10 minutes
const cmpData = new Map();                      // place key → loaded data (null = failed)
const pkey = p => `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`;
let cmpBy = 'fav', cmpCtl = null;
function comparePlaces() {
  const list = [...P.favourites];
  if (P.place && !list.some(f => samePlace(f, P.place))) list.unshift(P.place);
  return list;
}
function drawCompare(list, loading) {
  const rows = list.map((p, idx) => {
    const D = cmpData.get(pkey(p));
    const r = D === undefined || !RULES || !ADVICE ? { place: p, loading: true }
      : D === null ? { place: p, error: 'nem sikerült betölteni' } : compareRow(p, D, RULES, ADVICE, P);
    r.idx = idx; return r;
  });
  $('compareBody').innerHTML = viewCompare(rows, cmpBy, loading);
}
async function renderCompare(force = false) {
  const list = comparePlaces();
  if (list.length < 2) { $('compareBody').innerHTML = `<div class="card"><p>${T.compareEmpty}</p></div>`; return; }
  if ($('tab-compare').hidden) return;
  for (const [k, D] of cmpData) if (force || !D || Date.now() - D.fetchedAt > 10 * 60 * 1000) cmpData.delete(k);
  drawCompare(list, true);
  cmpCtl?.abort();
  const ctl = cmpCtl = new AbortController();
  const todo = list.filter(p => !cmpData.has(pkey(p)));
  const worker = async () => {
    while (todo.length && ctl === cmpCtl) {
      const p = todo.shift();
      try { cmpData.set(pkey(p), await loadPlace(p, { signal: ctl.signal, profile: P })); }
      catch (e) { if (e.name === 'AbortError') return; cmpData.set(pkey(p), null); }
      if (ctl === cmpCtl) drawCompare(list, true);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  if (ctl === cmpCtl) drawCompare(list, false);
}
$('compareBody').addEventListener('click', e => {
  const s = e.target.closest('[data-sort]');
  if (s) { cmpBy = s.dataset.sort; drawCompare(comparePlaces(), false); return; }
  const r = e.target.closest('[data-open]');
  if (r) { setPlace(comparePlaces()[+r.dataset.open], false); showTab('now'); }
});
$('compareBody').addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.matches('[data-open]')) e.target.click();
});

/* ---------- Beállítások ---------- */
function seg(name, options, value) {
  return `<div class="seg" role="group">${options.map(([v, l]) =>
    `<button type="button" data-set="${name}" data-val="${v}" aria-pressed="${String(v) === String(value)}">${l}</button>`).join('')}</div>`;
}
function renderSettings() {
  const advOpen = !!document.querySelector('#settingsBody details.adv[open]');
  $('settingsBody').innerHTML = `
    <fieldset><legend>${T.level} ${infoBtn('level')}</legend>
      ${seg('level', [['ovatos', T.levelOvatos], ['hivatalos', T.levelHivatalos]], P.level)}
      <p class="mute">${T.levelNote}</p>
      <label class="row gap"><input type="checkbox" id="sens" ${P.sensitive ? 'checked' : ''}> ${T.sensitive} ${infoBtn('sensitive')}</label>
    </fieldset>
    <fieldset><legend>${T.people} ${infoBtn('people')}</legend>${seg('people', [[0, '0'], [1, '1'], [2, '2+']], P.people)}
      <p class="mute">${T.peopleNote}</p></fieldset>
    <fieldset><legend>${T.pollen}</legend><div class="chk">
      ${Object.entries(POLLEN).map(([k, l]) => `<label><input type="checkbox" data-pollen="${k}" ${P.pollen.includes(k) ? 'checked' : ''}> ${l}</label>`).join('')}
    </div></fieldset>
    <fieldset><legend>${T.favs}</legend>
      ${P.favourites.length ? P.favourites.map((f, i) => `<div class="row gap" style="justify-content:space-between"><span>${esc(f.name)} <span class="mute">${esc(f.label)}</span></span><button type="button" data-delfav="${i}">${T.remove}</button></div>`).join('') : '<p class="mute">–</p>'}
    </fieldset>
    <fieldset><legend>${T.theme}</legend>${seg('theme', [['auto', 'Automatikus'], ['light', 'Világos'], ['dark', 'Sötét']], P.theme)}</fieldset>
    <fieldset><legend>${T.share}</legend><div class="row gap">
      <button type="button" id="shareApp">${T.shareApp}</button>
      <button type="button" id="sharePlace" ${P.place ? '' : 'disabled'}>${T.sharePlace}</button></div>
      <p id="shareMsg" class="mute" role="status"></p></fieldset>
    <fieldset><legend>Útmutató</legend><div class="row gap"><button type="button" id="tourAgain">Bemutató újra</button>
      ${isInstalled() ? '' : '<button type="button" id="installHelp">Kitétel a kezdőképernyőre</button>'}</div></fieldset>
    <details class="adv" ${advOpen ? 'open' : ''}><summary>Haladó beállítások (általában nem kell hozzányúlni)</summary>
      <label class="row gap"><input type="checkbox" id="corr" ${P.correct !== false ? 'checked' : ''}> Modell igazítása a közeli (≤ 10 km) hivatalos állomáshoz ${infoBtn('correct')}</label>
      <label for="proxyUrl">Proxy címe ${infoBtn('proxy')}</label>
      <input id="proxyUrl" type="url" inputmode="url" placeholder="${esc(DEFAULT_PROXY ? 'beállítva (alapértelmezett)' : 'nincs beállítva')}" value="${esc(P.proxy || '')}">
      <p class="mute">Üresen hagyva az alapértelmezett érvényes${DEFAULT_PROXY ? ' – ez a változat már be van állítva' : ''}.</p>
      <label for="waqiTok">WAQI-kulcs (nem kötelező) ${infoBtn('waqi')}</label>
      <input id="waqiTok" type="text" autocomplete="off" spellcheck="false" value="${esc(P.waqi || '')}">
      <p id="waqiState" class="mute">Ingyenes kulcs: aqicn.org/data-platform/token. Csak ezen az eszközön marad.</p>
    </details>
    <p class="mute">${RULES ? T.rules(RULES) : ''}<br>${T.disclaimer}</p>`;
  showProxyState();
}
// Which proxy sources are set up, from the proxy's own /health: so nobody wonders whether a key is missing.
async function showProxyState() {
  const el = $('waqiState');
  if (!el || !proxyBase(P)) return;
  try {
    const h = await fetchProxyHealth(P);
    const on = re => h.routes?.some(r => re.test(r.path) && r.enabled);
    const box = $('waqiState'); if (!box) return;
    box.innerHTML = P.waqi
      ? 'A saját kulcsodat használja (ezen az eszközön).'
      : on(/waqi/)
        ? '<b>✓ Be van állítva a proxyn</b>, nem kell ide beírni semmit. Külföldön a legközelebbi WAQI-állomást mutatja.'
        : 'A proxyn nincs WAQI-kulcs. Ha szeretnél, ide beírhatod a sajátodat (ingyenes: aqicn.org/data-platform/token).';
    const sum = [['HungaroMet-állomások', /hungaromet/], ['Meteoalarm', /meteoalarm/], ['német állomások', /uba/], ['WAQI', /waqi/]]
      .map(([n, re]) => `${n} ${on(re) ? '✓' : '–'}`).join(' · ');
    $('proxySum')?.remove();
    box.insertAdjacentHTML('afterend', `<p id="proxySum" class="mute">Ezen a változaton elérhető: ${sum}</p>`);
  } catch { /* offline: keep the static text */ }
}
$('settingsBody').addEventListener('click', async e => {
  const s = e.target.closest('[data-set]');
  if (s) { const k = s.dataset.set; P[k] = k === 'people' ? +s.dataset.val : s.dataset.val; saveProfile(P); applyTheme(); renderAll(); return; }
  const d = e.target.closest('[data-delfav]');
  if (d) { P.favourites.splice(+d.dataset.delfav, 1); saveProfile(P); renderAll(); return; }
  if (e.target.id === 'tourAgain') { showTab('now'); startTour(); return; }
  if (e.target.id === 'installHelp') { showInstallHelp(); return; }
  if (e.target.id === 'shareApp') share(location.origin + location.pathname);
  if (e.target.id === 'sharePlace' && P.place) {
    const p = P.place;
    share(`${location.origin}${location.pathname}#p=${p.lat.toFixed(4)},${p.lon.toFixed(4)},${encodeURIComponent(p.name)}`);
  }
});
$('settingsBody').addEventListener('change', e => {
  if (e.target.id === 'proxyUrl') {
    const v = e.target.value.trim();
    if (v && !/^https:\/\/[^\s/]+/.test(v) && !v.startsWith('http://localhost')) { e.target.setCustomValidity('https:// címet adj meg'); e.target.reportValidity(); return; }
    e.target.setCustomValidity(''); P.proxy = v; saveProfile(P); renderNow(true); return;
  }
  if (e.target.id === 'waqiTok') { P.waqi = e.target.value.trim().replace(/[^\w-]/g, ''); saveProfile(P); renderNow(true); return; }
  if (e.target.id === 'sens') P.sensitive = e.target.checked;
  if (e.target.id === 'corr') P.correct = e.target.checked;
  if (e.target.dataset.pollen) {
    const k = e.target.dataset.pollen;
    P.pollen = e.target.checked ? [...new Set([...P.pollen, k])] : P.pollen.filter(x => x !== k);
  }
  saveProfile(P); renderNow();
});
async function share(url) {
  try {
    if (navigator.share) { await navigator.share({ title: 'Légtisztaság', url }); return; }
    await navigator.clipboard.writeText(url); $('shareMsg').textContent = T.copied;
  } catch { $('shareMsg').textContent = url; }
}

/* ---------- search dialog ---------- */
const dlg = $('searchDlg');
$('placeBtn').onclick = () => { dlg.showModal(); $('q').focus(); };
$('closeDlg').onclick = () => dlg.close();

// search while typing (debounced) and on Enter
let typeTimer = null;
$('q').addEventListener('input', () => {
  clearTimeout(typeTimer);
  if ($('q').value.trim().length >= 3) typeTimer = setTimeout(runSearch, 350);
});
// Enter / Keres: when the list already answers this text, take the top hit at once
$('searchForm').addEventListener('submit', e => {
  e.preventDefault(); clearTimeout(typeTimer);
  if (listFor === $('q').value.trim() && candidates.length) { pick(selected >= 0 ? selected : 0); return; }
  runSearch(true);
});

let listFor = '';
function showResults(list, q) {
  const keep = selected >= 0 && candidates[selected] ? candidates[selected] : null;
  candidates = list; listFor = q;
  $('results').innerHTML = list.map((c, i) =>
    `<li><button type="button" data-i="${i}">${esc(c.name)}<small>${esc(c.label)}</small></button></li>`).join('');
  const again = keep ? list.findIndex(c => c.lat === keep.lat && c.lon === keep.lon) : -1;
  if (list.length) choose(again >= 0 ? again : 0);
}
async function runSearch(fromEnter = false) {
  const q = $('q').value.trim(); if (!q) return;
  searchCtl?.abort(); const ctl = searchCtl = new AbortController();
  $('searchMsg').textContent = T.searching;
  // the old list and map belong to the old text: clear them
  $('results').innerHTML = ''; $('map').hidden = true; candidates = []; selected = -1; listFor = '';
  let shown = false;
  try {
    const list = await search(q, ctl.signal, l => { if (ctl === searchCtl) { shown = true; showResults(l, q); $('searchMsg').textContent = T.searchingMore; } });
    if (ctl !== searchCtl) return;
    showResults(list, q);
    $('searchMsg').textContent = list.length ? T.pickHint : T.noResults;
    if (fromEnter && list.length && !shown) pick(0);   // Enter before any result: go to the top hit when it arrives
  } catch (err) {
    if (err.name === 'AbortError' || ctl !== searchCtl) return;
    $('searchMsg').textContent = candidates.length ? T.pickHint : T.offline;
  }
}
// one click on a result selects it; hovering/focusing previews it on the map
$('results').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) pick(+b.dataset.i); });
$('results').addEventListener('mouseover', e => { const b = e.target.closest('[data-i]'); if (b && +b.dataset.i !== selected) choose(+b.dataset.i); });
$('results').addEventListener('focusin', e => { const b = e.target.closest('[data-i]'); if (b) choose(+b.dataset.i); });
$('pickBtn').onclick = () => { if (selected >= 0) pick(selected); };
function pick(i) { setPlace(candidates[i], $('pickFav').checked); dlg.close(); }

$('gpsBtn').onclick = () => {
  if (!navigator.geolocation) { $('searchMsg').textContent = T.gpsDenied; return; }
  $('searchMsg').textContent = T.gpsAsk;
  navigator.geolocation.getCurrentPosition(async pos => {
    const c = await reverse(pos.coords.latitude, pos.coords.longitude);
    candidates = [c]; pick(0);   // your own location: no second tap needed
  }, () => { $('searchMsg').textContent = T.gpsDenied; }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 });
};

function choose(i) {
  selected = i;
  document.querySelectorAll('#results [data-i]').forEach(b => +b.dataset.i === i ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current'));
  $('pickRow').hidden = false;
  showOnMap(candidates[i]);
}

let leafletLoading = null;
function loadLeaflet() {
  if (window.L) return Promise.resolve();
  if (leafletLoading) return leafletLoading;
  leafletLoading = new Promise((res, rej) => {
    const css = document.createElement('link'); css.rel = 'stylesheet';
    // pinned version with Subresource Integrity: the browser refuses a changed file
    css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'; css.integrity = 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY='; css.crossOrigin = '';
    document.head.append(css);
    const s = document.createElement('script'); s.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    s.integrity = 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo='; s.crossOrigin = '';
    s.onload = res; s.onerror = rej; document.head.append(s);
  });
  return leafletLoading;
}
async function showOnMap(c) {
  try {
    await loadLeaflet();
    $('map').hidden = false;
    if (!map) {
      map = L.map('map', { zoomControl: true, attributionControl: true });
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 18, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> közreműködők'
      }).addTo(map);
    }
    map.setView([c.lat, c.lon], c.src === 'Open-Meteo' ? 11 : 15);
    if (marker) marker.setLatLng([c.lat, c.lon]); else marker = L.marker([c.lat, c.lon]).addTo(map);
    setTimeout(() => map.invalidateSize(), 50);
  } catch { $('map').hidden = true; }
}

/* ---------- shared place link: #p=lat,lon,name ---------- */
function readHash() {
  const m = location.hash.match(/^#p=(-?\d+\.?\d*),(-?\d+\.?\d*),?(.*)$/);
  if (!m) return;
  const lat = +m[1], lon = +m[2];
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return;
  let name = '';
  try { name = decodeURIComponent(m[3] || '').trim().slice(0, 80); } catch { /* malformed %-escape: use the coordinates */ }
  P.place = { name: name || `${lat}, ${lon}`, label: 'megosztott hely', lat, lon, cc: '', tz: null, src: 'link' };
  history.replaceState(null, '', location.pathname);
  return true;
}

/* ---------- boot ---------- */
function renderAll() { renderHeader(); renderInstall(); renderNow(); renderCompare(); renderSettings(); }
applyTheme(); if (readHash()) saveProfile(P); renderAll();
window.addEventListener('hashchange', () => { if (location.hash.startsWith('#p=')) { readHash(); saveProfile(P); renderAll(); } });
Promise.all(['rules/thresholds.json', 'rules/advice.json'].map(u => fetch(u, { cache: 'no-cache' }).then(r => r.json())))
  .then(([t, a]) => { RULES = t; ADVICE = a; renderSettings(); renderNow(); renderCompare(); }).catch(() => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
