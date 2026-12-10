# Légtisztaság

Egyszerű, ingyenes környezet-egészségügyi tábla bármely helyre: légszennyezés, pollen, UV, hőség és hideg, időjárási figyelmeztetések, és ha van, folyó, tenger, tűz és földrengés. Egy ítélet, legfeljebb három teendő és egy 48 órás sáv. Fiók nincs, nem naplóz semmit; a család ugyanazt a linket használja, mindenki a saját eszközén állítja be magának.

> **Nem orvosi tanács.** Becslés nyilvános mérésekből és modellekből. Vészhelyzetben, szmogriadónál vagy árvíznél mindig a hatóság (katasztrófavédelem, vízügy, NNGYK, HungaroMet) a mérvadó.

## Megnyitás és telepítés

- **Böngészőben:** nyisd meg a linket (PC-n és telefonon is).
- **iPhone:** Safari → Megosztás gomb → *Főképernyőhöz adás*. Ezután saját ikonról, teljes képernyőn indul.
- **Android:** Chrome → ⋮ menü → *Alkalmazás telepítése* (vagy *Hozzáadás a kezdőképernyőhöz*).
- **PC (Chrome/Edge):** a címsor jobb szélén a telepítés ikon.

Internet nélkül az utolsó betöltött állapotot mutatja (helyenként, az utolsó négy helyre), jól láthatóan jelölve, hogy nem friss.

## Használat

- **Hely:** fent a hely nevére koppintva keresés (város, utca, falu) térképes ellenőrzéssel, vagy „📍 Saját helyem” (helymeghatározás). A „kiválasztáskor kedvencekhez adom” jelölővel a hely fent gombként megjelenik; törölni a Beállításokban lehet.
- **Most:** ítélet (EEA-index szerinti sáv), megbízhatóság (●●● / ●●○ / ●○○), a fő ok, legfeljebb 3 teendő, a 48 órás PM2,5-sáv a legtisztább ablakkal (★), majd a zászlók (figyelmeztetések). Alatta a három forrás külön sorban: hivatalos mérés, közösségi szenzorok, modell. Az „Átlag” sor csak tájékoztató, a tanács nem erre épül.
- **Összehasonlítás:** a kedvenc helyek egy táblában (most, hét, csúcs, trend); sorra koppintva megnyílik.
- **Beállítások:** tanácsszint, érzékenység, otthon tartózkodók száma, saját pollenek, kedvencek, téma, megosztás; haladóknak a proxy címe és a saját WAQI-kulcs.

### Megosztás a családdal

*Beállítások → Megosztás*: „App linkje” vagy „Ennek a helynek a linkje” (a link a helyet is tartalmazza: `#p=szélesség,hosszúság,név`). A beállítások (szint, érzékenység, pollen, kulcs) **nem** kerülnek a linkbe; mindenki a saját eszközén állítja be.

## Hogyan születik a tanács

### Két szint

| Szint | Mit jelent |
|---|---|
| **Óvatos** (alapértelmezett) | A hivatalos ajánlások mellett elővigyázatossági tanácsok is. Ha a források eltérnek, a rosszabbal számol (állomás, használható szenzorok, modell közül). |
| **Csak hivatalos** | Csak hatósági szabályok és ajánlások (EEA-üzenetek, WHO, EU, magyar szmog- és hőségriasztási feltételek). Ha van közeli friss hivatalos állomás, az dönt. |

### A/B/C jelölés minden tanács mellett

- **A**: hivatalos szabály vagy irányelv (pl. EEA-index üzenete, Meteoalarm, EU tájékoztatási küszöb)
- **B**: vizsgálatok támasztják alá (pl. légtisztító, ózon miatti reggeli edzés)
- **C**: elővigyázatosság (pl. FFP2 rossz levegőnél, mellékutca NO₂ miatt, modellalapú árvízjelzés)

Minden küszöb és szöveg a `rules/` mappában van (verzióval, forrással, ellenőrzési dátummal), nem a kódban:
- `rules/thresholds.json`: EEA-index (2025-ös, óránkénti sávok), WHO 2021, EU 2024/2881, magyar szmogriadó (4/2011. VM), US AQI 2024, pollen-, UV-osztályok
- `rules/advice.json`: minden tanácsszabály szintje, A/B/C besorolása és szövege

### Megbízhatóság

- **●●●** közeli (≤ 10 km), friss (≤ 3 óra) hivatalos mérés
- **●●○** a modellt egyező közeli szenzorok erősítik meg, vagy a modell a közeli állomásnál rosszabbat mutat (ilyenkor az Óvatos szint a rosszabbal számol, és ezt ki is írja)
- **●○○** csak modell (globális modellnél ez külön jelölve)

### Modell-korrekció

Ha 10 km-en belül van hivatalos állomás friss (legfeljebb 90 perces), órás PM2,5-mérése, a modell-előrejelzést hozzá igazítja (szorzó 0,25–4 között), és ez a korrekció 24 óra alatt fokozatosan elhalványul. Ez mindig ki van írva a sáv alatt. WAQI-ból visszaszámolt értékhez nem igazít. Kísérleti funkció: a *Beállítások*ban kikapcsolható („Modell-előrejelzés igazítása…”).

## Honnan jön az egyes szám

| Mi | Forrás | Hol látszik |
|---|---|---|
| PM2,5, PM10, NO₂, O₃, SO₂, CO, pollen, por, füst, UV (modell) | CAMS Európa (~10 km) / globális (~45 km) az Open-Meteón át | Ítélet, sáv, Részletek |
| „Szokásos érték” | ugyanez a modell az elmúlt 5 év azonos időszakában | 48 órás sáv alatt |
| Időjárás, keveredési réteg, inverzió | Open-Meteo időjárás-modellek | Időjárás és légkör |
| Közösségi szenzorok | Sensor.Community, 5 km-en belül, medián | Közösségi szenzorok sor |
| Hivatalos állomás | HU: HungaroMet · SI: ARSO · Lombardia: ARPA · Dél-Tirol: APPA Bolzano · DE: Umweltbundesamt · máshol: WAQI saját kulccsal | Hivatalos mérés sor |
| Figyelmeztetések | Meteoalarm (az országos meteorológiai szolgálatok hivatalos figyelmeztetései) | Zászlók |
| UV-előrejelzés (HU) | HungaroMet nyílt adat | Hivatalos mérés sor, UV-tanács |
| Folyó vízhozama | GloFAS (Copernicus) modell, 10 év alapján | Víz: folyó és tenger |
| Hullám, vízhőmérséklet | Open-Meteo Marine (csak tengerparton) | Víz: folyó és tenger |
| Leégett területek | EFFIS (Copernicus) műholdas térkép, 7 nap, 50 km | Zászló |
| Földrengések | USGS, 24 óra (M4,5+ 300 km-en, M3+ 100 km-en belül) | Zászló |

Ami egy helyen nem létezik (pl. tenger a szárazföldön, kis patak, pollen télen), az el van rejtve. A *Források és frissesség* blokk minden forrás állapotát és válaszidejét mutatja.

## Adatvédelem

- Nincs fiók, nincs szerveroldali naplózás, nincs analitika, nincs süti.
- Az eszközön tárolt adatok (localStorage): beállítások és kedvencek, az utolsó négy hely adatai offline használatra, a helyekhez tartozó régiónév (figyelmeztetésekhez), a német állomáslista, a folyó 10 éves vízhozam-eloszlása (7 napig) és hogy egy hely szárazföldi-e (30 napig). Az offline másolat 3 nap után törlődik, és WAQI-adatot nem tartalmaz.
- A koordináták a hely adataihoz közvetlenül a forrásokhoz mennek (Open-Meteo, Sensor.Community stb.). A figyelmeztetésekhez szükséges régiót a proxy kérdezi le a Nominatimtól, ~1 km-re kerekített koordinátával; a választ 30 napig megosztva tárolja, kihez tartozik, azt nem. A proxy személyes adatot nem tárol és nem naplóz.
- A WAQI-kulcs csak az adott eszközön marad, és csak a WAQI-hoz megy. A régió visszakereséséhez csak a Nominatim (OpenStreetMap) kap koordinátát, a proxyn át (legfeljebb ~1 kérés/mp az egész alkalmazásra); a BigDataCloud kikerült.

## Proxy (Cloudflare Worker)

Néhány hivatalos forrás böngészőből nem érhető el közvetlenül (CORS, tömörített fájlok). Ezeket egy ingyenes Cloudflare Worker hozza le és gyorsítótárazza: Meteoalarm, HungaroMet, Umweltbundesamt, valamint a Nominatim régiókeresés (sorba állítva, hogy az egész alkalmazás a Nominatim 1 kérés/mp szabályán belül maradjon). Az Origin-ellenőrzés csak az alkalmi használatot szűri, nem jelszó: a HungaroMet-térkép (`OLM`) nyilvános telepítésben maradjon kikapcsolva. A nyilvános kód nem tartalmaz proxycímet (`js/config.js` üres), így a nyilvános változat senkinek a proxyját nem használja; a magyar és német állomások és a figyelmeztetések ott rejtve maradnak. Saját példányhoz a Worker egy titkos útvonalon ki is szolgálja az alkalmazást a saját címével (`APP_PATH`, `APP_SOURCE`). Beállítás: [`worker/SETUP.md`](worker/SETUP.md). A HungaroMet légszennyezettségi térkép (`OLM`) csak engedéllyel kapcsolható be.

## Fejlesztés

Nincs build lépés: sima ES-modulok.

```powershell
cd levego-tabla
py -m http.server 8791 --bind ::1
```

- Alkalmazás: `http://localhost:8791/`
- Tanácsmotor- és forrás-tesztek: `http://localhost:8791/tests/index.html`
- Proxy-tesztek (hálózat nélkül, ál-forrásokkal): `http://localhost:8791/tests/worker.html`

Mappák: `js/` (felület, adatbetöltés, tanácsmotor), `js/sources/` (forrás-adapterek), `rules/` (küszöbök és tanácsszabályok), `sources/registry.json` (minden forrás végpontja, licence, kötelező forrásmegjelölése, nyilvános használhatósága), `worker/` (proxy), `tests/`.

## Licenc és forrásmegjelölés

A kód: MIT (lásd `LICENSE`). Az adatok a saját forrásaik licence alá tartoznak; a részletek és a kötelező szövegek a [`THIRD-PARTY-DATA.md`](THIRD-PARTY-DATA.md)-ben és a `sources/registry.json`-ban. Röviden: Copernicus Atmosphere Monitoring Service és Copernicus EMS (GloFAS, EFFIS), Open-Meteo.com (CC BY 4.0), Sensor.Community (ODbL), © OpenStreetMap közreműködők (ODbL), Meteoalarm (EUMETNET), HungaroMet, ARSO, ARPA Lombardia, APPA Bolzano, Umweltbundesamt (mit Daten der Messnetze der Länder und des Bundes), Photon (komoot), USGS, World Air Quality Index Project (csak saját kulccsal).

## Ismert korlátok

- A modell 10 km-es (Európán kívül 45 km-es) rácson számol: utcaszintű különbségeket nem lát.
- Az olcsó szenzorok párás időben túlbecsülnek; ilyenkor a tanács nem használja őket.
- Az árvízjelzés modellből jön, csak a nagy folyókra; hivatalos előrejelzést nem helyettesít.
- A tűzjelzés a már leégett területeket mutatja (heti térkép), nem az aktív tüzeket.
- A Meteoalarm-figyelmeztetéseket közigazgatási nevek és kódok alapján rendeli a helyhez, nem a figyelmeztetés pontos területe szerint: határ közelében a szomszéd régió figyelmeztetése is megjelenhet, vagy elmaradhat.
- A szmogriadó-jelzés becslés (modell + előrejelzés); elrendelni csak a polgármester tud.
- A Meteoalarm JSON-végpont nyilvános újrafelhasználásához még írásos megerősítés kell; a HungaroMet-térképhez engedély.
- Szabálykészlet: v2026.12, ellenőrizve 2026-12-07, következő felülvizsgálat 2027-03.
