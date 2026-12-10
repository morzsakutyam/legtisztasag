// Short plain-Hungarian explanations behind the (i) buttons, and the first-start guided tour.
// Texts may contain simple HTML (<b>, <br>); they are written here, never taken from data.

export const INFO = {
  verdict: ['Mit jelent a színes címke?',
    'Az Európai Környezetvédelmi Ügynökség (EEA) hatfokú légminőség-indexe: <b>jó · elfogadható · közepes · rossz · nagyon rossz · rendkívül rossz</b>. Mindig a legrosszabb szennyező dönt. Ha a közelben (10 km-en belül) van hivatalos mérőállomás friss adattal, a címke a mérést követi, nem a modellt.'],
  pm25: ['PM2,5 – a legfontosabb szám',
    'A 2,5 mikrométernél kisebb porszemcsék mennyisége egy köbméter levegőben (µg/m³). Ezek jutnak a legmélyebbre a tüdőbe és a vérbe, ezért az egészségre ez a legfontosabb mutató – az EEA szerint Európában ez okozza a legtöbb légszennyezés miatti megbetegedést.<br><br>WHO-ajánlás: napi átlag legfeljebb <b>15</b>, éves átlag legfeljebb <b>5</b> µg/m³.<br>Fő források télen: fűtés (főleg fa és szén), közlekedés, ipar, és messziről érkező szennyezés.'],
  conf: ['Megbízhatóság (pöttyök)',
    '<b>●●●</b> 10 km-en belül hivatalos mérőállomás, friss adattal – ez a legpontosabb.<br><b>●●○</b> van közeli mérés, de csak részben (pl. régebbi adat, vagy közösségi szenzorok).<br><b>●○○</b> csak a modell becslése (kb. 10 km-es rács) – a valóság ettől eltérhet, főleg télen, szélcsendben.'],
  source: ['Honnan jön a fenti szám?',
    'Háromféle adat van:<br>• <b>Hivatalos mérőállomás</b> – pontos műszer, de csak ott, ahol van állomás.<br>• <b>Közösségi szenzorok</b> – olcsó, lakók által kitett mérők; a változást jól mutatják, párás időben túlbecsülnek.<br>• <b>Modell</b> (Copernicus CAMS) – mindenhol van és előre is jelez, de kb. 10×10 km-es átlagot számol, így egy utcára pontatlan lehet.<br><br>Ha van közeli mérés, a címke azt követi. A modell a 48 órás előrejelzéshez kell.'],
  level: ['Óvatos vagy Csak hivatalos?',
    '<b>Óvatos</b>: a hivatalos ajánlások mellett elővigyázatossági tanácsokat is ad (pl. FFP2 maszk magasabb szennyezésnél), és ha két mérés eltér, a rosszabbat veszi alapul.<br><b>Csak hivatalos</b>: csak a hatóságok (WHO, EEA, magyar szabályok) ajánlásai, és a hivatalos állomás értéke.<br>Egyik sem orvosi tanács.'],
  grade: ['Mit jelent az A / B / C betű?',
    'Mennyire erős a tanács mögötti bizonyíték:<br><b>A</b> – hivatalos szabály vagy irányelv (WHO, EU, magyar jogszabály)<br><b>B</b> – tudományos vizsgálatok támasztják alá<br><b>C</b> – elővigyázatosság: ésszerű, de kevesebb a bizonyíték'],
  strip: ['A 48 órás grafikon',
    'Óránkénti PM2,5 <b>előrejelzés</b> a modellből, a most-tól két napra előre. Az oszlop színe az EEA-kategória. A szaggatott vonal a WHO napi ajánlása (15 µg/m³). A ★ a következő 24 óra legtisztább 2 órája 7 és 22 óra között – szellőztetéshez, sporthoz.<br><br>„Elmúlt 7 nap átlaga” és „ilyenkor itt szokásos”: ugyanennek a modellnek az értékei, a szokásos a 2022–2025-ös évek azonos időszakából. Ha a modell épp túlbecsül, ezek is magasabbak lehetnek, mint a mérések.'],
  cause: ['Honnan a szennyezés?',
    'A modell becsüli, milyen részecskékből áll a por. „Fűtés füstje” akkor jelenik meg, ha sok benne az égésből származó korom és szerves anyag.<br><br>A gázfűtés szinte nem bocsát ki port: a fűtési füst döntően a fa- és széntüzelésből jön – akkor is, ha csak a háztartások kis része tüzel így, és a városba a környékről is beáramlik. Budapesten is mérhető a téli fatüzelés hatása. Ez becslés, nem mérés.'],
  inversion: ['Mi az inverzió?',
    'Normálisan felfelé hűl a levegő, és a szennyezés felszáll. Inverziókor fent melegebb a levegő, mint lent – mint egy fedő: a füst és a kipufogógáz a talaj közelében marad. Télen, szélcsendes, ködös napokon gyakori. Ilyenkor rövid szellőztetés és kevesebb kinti sport ajánlott.'],
  lines: ['Mérések és modell egymás mellett',
    'Itt külön sorban látod a három forrást, összemosás nélkül: <b>hivatalos állomás</b>, <b>közösségi szenzorok</b> és <b>modell</b>. Ha nagyon eltérnek, az nem hiba: más helyen, más módon, más időpontban mérnek. A mérés (főleg a hivatalos) mindig közelebb van a valósághoz, mint a modell.'],
  pollutants: ['Mik ezek az anyagok?',
    '<b>PM2,5 / PM10</b> – finom és durvább por.<br><b>NO₂</b> – nitrogén-dioxid, főleg a forgalomból.<br><b>O₃</b> – ózon, nyáron, napsütésben keletkezik.<br><b>SO₂</b> – kén-dioxid, ipar és szénfűtés.<br><b>CO</b> – szén-monoxid, égésből.<br><br>Az értékek a <b>modell</b> becslései erre a helyre (nem helyi mérés).<br><b>WHO</b>: az egészségügyi ajánlás. <b>EU tájékoztatás / riasztás</b>: e felett a hatóság tájékoztatja, illetve riasztja a lakosságot. <b>HU szmogriadó</b>: a magyar szmogriadó küszöbei.'],
  sensors: ['Közösségi szenzorok',
    'Lakók által kihelyezett olcsó szenzorok (Sensor.Community). A közelben lévők mérését látod, távolsággal. A trendet jól mutatják; párás, ködös időben az értékük túl magas lehet.'],
  sources: ['Adatforrások',
    'Innen tölti be az app az adatokat. ● = rendben megjött (zárójelben, mennyi ideig tartott), ○ = most nem érhető el. A lap alján a források szerzői jogi megjelölése van – ezt a szolgáltatók kérik.'],
  compare: ['Összehasonlítás',
    'A kedvenc helyeid egymás mellett. <b>Most</b>: ugyanaz, mint a hely saját nézetében (PM2,5, µg/m³; kis <sup>h</sup> = hivatalos állomás, <sup>sz</sup> = szenzorok). <b>7 nap átlag</b>: modell; ↗ rosszabb, ↘ jobb a szokásosnál. <b>4 nap csúcs</b>: a modell szerinti legrosszabb óra a következő 4 napban. A pöttyök a megbízhatóság. Koppints egy sorra a részletekért.'],
  people: ['Otthon tartózkodók',
    'Hány ember van általában otthon napközben. Ebből számolja, hányszor érdemes naponta szellőztetni (a kilélegzett pára és szén-dioxid miatt): 1 fő → 2–3 alkalom, 2 vagy több → 4–5 alkalom, 0 → nem ad ilyen javaslatot. A „Most” lapon a tanácsok alatt jelenik meg.'],
  sensitive: ['Érzékeny vagyok',
    'Ha be van jelölve, a tanácsok már alacsonyabb szennyezésnél jelzik, hogy maradj bent vagy halaszd a sportot (az EEA érzékeny csoportokra szóló ajánlása szerint).'],
  correct: ['Modell igazítása az állomáshoz',
    'Ha 10 km-en belül van hivatalos állomás friss számmal, a modell előrejelzését hozzáigazítja (ha a mérés fele annyi, a modellt is felezi), és ez 24 óra alatt elhalványul. Kísérleti funkció.'],
  proxy: ['Proxy – mi ez?',
    'Egy kis közvetítő szerver. Egyes hivatalos adatforrások (HungaroMet, Meteoalarm, német UBA) böngészőből közvetlenül nem érhetők el, ezért ezeket egy proxy kéri le. A családi linkben ez már be van állítva, nem kell hozzányúlni.'],
  waqi: ['WAQI-kulcs – mi ez?',
    'A World Air Quality Index (aqicn.org) a világ hivatalos mérőállomásait gyűjti. Ahol az app saját forrásai nem érnek el (pl. külföldön), innen mutatja a legközelebbi hivatalos állomást. A családi változatban ez már be van állítva, nem kell semmit beírni. Saját ingyenes kulcsot csak akkor írj ide, ha a nyilvános változatot használod; a kulcs csak ezen az eszközön marad.']
};

/* ---------- putting the app on the home screen ---------- */
// The exact menu names are checked against real screenshots; images go to help/ when we have them.
export function platform(ua = navigator.userAgent) {
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (ios) return /CriOS|FxiOS|EdgiOS/.test(ua) ? 'ios-other' : 'ios';
  if (/Android/.test(ua)) return 'android';
  return 'desktop';
}
// menu names: Hungarian first, the English iPhone wording in brackets (phones set to English show that)
const shot = (f, alt) => `<img class="shot" src="help/${f}" alt="${alt}" loading="lazy">`;
export const INSTALL = {
  ios: ['iPhone / iPad – Safari',
    '<ol><li>Koppints a <b>Megosztás</b> (Share) gombra: négyzet felfelé mutató nyíllal – lent középen, vagy a <b>…</b> menüben.</li><li>Görgess lejjebb, és válaszd: <b>Főképernyőhöz adás</b> (Add to Home Screen).</li><li>Legyen bekapcsolva: <b>Megnyitás webappként</b> (Open as Web App), ha látod.</li><li>Jobb felül: <b>Hozzáadás</b> (Add).</li></ol>Ezután a kezdőképernyőn ott lesz a Légtisztaság ikon; onnan úgy nyílik, mint egy app.'],
  'ios-other': ['iPhone / iPad – Chrome',
    `<ol><li>A címsor jobb végén koppints a <b>Megosztás</b> ikonra (négyzet felfelé mutató nyíllal).${shot('ios-chrome-1.jpg', 'A megosztás ikon a címsor jobb végén')}</li>
    <li>Jobbra lent koppints: <b>Továbbiak</b> (View More).${shot('ios-chrome-2.jpg', 'A Továbbiak gomb a megosztás ablak alján')}</li>
    <li>Válaszd: <b>Főképernyőhöz adás</b> (Add to Home Screen).${shot('ios-chrome-3.jpg', 'A Főképernyőhöz adás menüpont')}</li>
    <li>Hagyd bekapcsolva: <b>Megnyitás webappként</b> (Open as Web App), majd jobb felül: <b>Hozzáadás</b> (Add).${shot('ios-chrome-4.jpg', 'A webapp-kapcsoló és a Hozzáadás gomb')}</li></ol>
    Kész: a kezdőképernyőn ott a Légtisztaság ikon.`],
  android: ['Android – Chrome',
    '<ol><li>Jobb felül koppints a <b>⋮</b> (három pont) menüre.</li><li>Válaszd: <b>Hozzáadás a kezdőképernyőhöz</b> vagy <b>Alkalmazás telepítése</b>.</li><li>Erősítsd meg: <b>Telepítés</b> / <b>Hozzáadás</b>.</li></ol>'],
  desktop: ['Számítógép – Chrome vagy Edge',
    '<ol><li>A címsor jobb végén kattints a <b>telepítés</b> ikonra (képernyő lefelé mutató nyíllal), ha látod.</li><li>Ha nincs ilyen: <b>⋮</b> (Edge-ben <b>…</b>) menü → keresd a <b>telepítés</b> / <b>Alkalmazások</b> pontot.</li><li>Kattints: <b>Telepítés</b>.</li></ol>Utána a Start menüből vagy az asztalról saját ablakban nyílik meg.']
};
export const isInstalled = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

// [selector, title, text]; steps whose element is missing are skipped
export const TOUR = [
  ['#installCard', 'Tedd ki a kezdőképernyőre', 'Így egy koppintással megnyílik, mint egy app. A „Megmutatom, hogyan” gomb lépésenként leírja a te eszközödre.'],
  ['#placeBtn', 'Hely kiválasztása','Ide koppintva választasz helyet: írd be a település vagy a cím nevét, vagy nyomd meg a „Saját helyem” gombot.'],
  ['#favs', 'Kedvenc helyek', 'A kiválasztott helyek itt maradnak – egy koppintással váltasz köztük.'],
  ['.hero .badge', 'Összkép', 'Milyen most a levegő, egy szóban: jó, elfogadható, közepes, rossz… A szín is ezt mutatja.'],
  ['.hero .big', 'A legfontosabb szám', 'PM2,5: a finom por mennyisége. Ez a legfontosabb egészségügyi mutató. Az (i) gombok mindenhol rövid magyarázatot adnak.'],
  ['.hero .conf', 'Mennyire biztos?', 'Három pötty: közeli hivatalos mérés. Egy pötty: csak modellbecslés.'],
  ['.hero .acts', 'Mit tegyél?', 'A legfontosabb tanácsok. Az A/B/C betű mutatja, mennyire erős mögötte a bizonyíték.'],
  ['.stripcard', 'Következő 48 óra', 'Óránkénti előrejelzés. A ★ jelzi a legtisztább 2 órát – szellőztetéshez, sporthoz.'],
  ['.lines', 'Honnan jönnek az adatok?', 'Hivatalos állomás, közösségi szenzorok és modell – külön sorban, hogy lásd, ha eltérnek.'],
  ['details.grp', 'Részletek', 'Koppints a címre a lenyitáshoz: szennyező anyagok, pollen, időjárás, források.'],
  ['.tabs [data-tab=compare]', 'Összehasonlítás', 'A kedvenc helyeid egymás mellett: hol tisztább most, és a következő napokban.'],
  ['.tabs [data-tab=settings]', 'Beállítások', 'Tanácsok szintje, érzékenység, pollenek, megjelenés, megosztás.'],
  ['#helpBtn', 'Útmutató', 'Ezt a bemutatót bármikor újra megnézheted innen.']
];

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const infoBtn = k => `<button type="button" class="info" data-info="${k}" aria-label="Mit jelent? (${esc(INFO[k]?.[0] || '')})">i</button>`;

/* ---------- the tour ---------- */
let el = null;
export function startTour(onEnd) {
  const steps = TOUR.filter(([sel]) => { const n = document.querySelector(sel); return n && n.getClientRects().length; });
  if (!steps.length) return;
  endTour();
  el = document.createElement('div');
  el.className = 'tour';
  // four dark panels around the highlighted element (a huge box-shadow is unreliable on phones)
  el.innerHTML = '<div class="tour-dim"></div><div class="tour-dim"></div><div class="tour-dim"></div><div class="tour-dim"></div><div class="tour-hole"></div><div class="tour-card" role="dialog" aria-live="polite"><b class="tour-t"></b><p class="tour-x"></p><div class="row gap tour-nav"><button type="button" class="ghost" data-t="skip">Kihagyom</button><span class="tour-n mute"></span><button type="button" data-t="prev">Vissza</button><button type="button" class="pri" data-t="next">Tovább</button></div></div>';
  document.body.append(el);
  let i = 0;
  const show = () => {
    const [sel, t, x] = steps[i], n = document.querySelector(sel);
    el.querySelector('.tour-t').textContent = t; el.querySelector('.tour-x').textContent = x;
    el.querySelector('.tour-n').textContent = `${i + 1}/${steps.length}`;
    el.querySelector('[data-t=prev]').hidden = i === 0;
    el.querySelector('[data-t=next]').textContent = i === steps.length - 1 ? 'Kész' : 'Tovább';
    if (n.closest('details') && !n.closest('details').open && !n.matches('details')) n.closest('details').open = true;
    n.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setTimeout(() => place(n), 380);
  };
  const place = n => {
    if (!el) return;
    const r = n.getBoundingClientRect(), pad = 6, hole = el.querySelector('.tour-hole'), card = el.querySelector('.tour-card');
    const L0 = Math.max(0, r.left - pad), T0 = Math.max(0, r.top - pad), R0 = Math.min(innerWidth, r.right + pad), B0 = Math.min(innerHeight, r.bottom + pad);
    Object.assign(hole.style, { left: L0 + 'px', top: T0 + 'px', width: R0 - L0 + 'px', height: B0 - T0 + 'px' });
    const [a, b, c, d] = el.querySelectorAll('.tour-dim'), px = v => v + 'px';
    Object.assign(a.style, { left: 0, top: 0, width: '100%', height: px(T0) });
    Object.assign(b.style, { left: 0, top: px(B0), width: '100%', bottom: 0 });
    Object.assign(c.style, { left: 0, top: px(T0), width: px(L0), height: px(B0 - T0) });
    Object.assign(d.style, { left: px(R0), top: px(T0), right: 0, height: px(B0 - T0) });
    const below = r.bottom + 12, h = card.offsetHeight, vh = innerHeight;
    card.style.top = (below + h < vh - 70 ? below : Math.max(10, r.top - h - 12)) + 'px';
  };
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-t]'); if (!b) return;
    if (b.dataset.t === 'skip' || (b.dataset.t === 'next' && i === steps.length - 1)) { endTour(); onEnd?.(); return; }
    i += b.dataset.t === 'next' ? 1 : -1; show();
  });
  addEventListener('resize', reflow);
  show();
  function reflow() { if (el) place(document.querySelector(steps[i][0])); }
  el._reflow = reflow;
}
export function endTour() {
  if (!el) return;
  removeEventListener('resize', el._reflow);
  el.remove(); el = null;
}
