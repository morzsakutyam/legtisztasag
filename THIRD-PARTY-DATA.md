# Third-party data and software

The code of Levegő-tábla is MIT-licensed (see `LICENSE`). **The data it shows is not**: each source keeps its own licence, and the app must keep showing the attribution lines below. The machine-readable list is `sources/registry.json`; this file is the human summary. Last checked: 2026-12-08.

| Source | What for | Licence / terms | Attribution the app shows | Public use |
|---|---|---|---|---|
| Open-Meteo (forecast, air quality, archive, geocoding, marine, flood) | models, search | CC BY 4.0; free tier non-commercial, < 10 000 calls/day | Weather and air-quality data by Open-Meteo.com (CC BY 4.0, both linked) + processing notice | yes |
| Copernicus CAMS (via Open-Meteo) | air-quality model | Copernicus licence | Generated using Copernicus Atmosphere Monitoring Service information {year} | yes |
| GloFAS / Copernicus EMS (via Open-Meteo) | river flow | Copernicus EMS | GloFAS / Copernicus EMS | yes |
| EFFIS | burnt areas, 7 days | CC BY 4.0 (EU / Copernicus EMS) | European Union, Copernicus Emergency Management Service (EFFIS, CC BY 4.0), linked + processing notice | with attribution |
| Sensor.Community | low-cost PM sensors | ODbL 1.0 | Sensor.Community (ODbL) | yes |
| OpenStreetMap tiles | picker map | ODbL; OSMF tile policy (no offline caching) | © OpenStreetMap contributors | yes |
| Photon (komoot) | address search | ODbL data; fair use of the public instance | Geocoding via Photon (komoot), © OpenStreetMap contributors | with attribution, user-triggered only |
| Nominatim | region for warnings | ODbL; max 1 request/s for the whole app | © OpenStreetMap contributors / Nominatim | via the proxy: spaced ≥ 1.1 s, shared 30-day cache per ~1 km cell |
| Meteoalarm (EUMETNET) | weather warnings | the JSON feed route used is not documented as a re-use API (portal documents Atom feeds and EDR) | Meteoalarm (EUMETNET), linked, + issuing national service | **unverified**: written confirmation to request before public release |
| HungaroMet ODP | UV forecast | ODP terms: attribution, data unmodified | HungaroMet (odp.met.hu) | yes |
| HungaroMet air-quality map | station index colour (HU) | **not** covered by ODP; permission requested | HungaroMet | **family proxy only** until permission |
| ARSO | Slovenian stations | public data, source required | Vir: ARSO | with attribution |
| ARPA Lombardia (Regione Lombardia) | Lombard stations | CC0 1.0 (dataset metadata, checked 2026-12-08) | Fonte: Regione Lombardia – dati ARPA Lombardia (CC0 1.0), feldolgozva | yes |
| APPA Bolzano | South Tyrol stations | CC0 | Provincia autonoma di Bolzano – APPA (CC0) | yes |
| Umweltbundesamt | German stations | free use incl. adaptation, with source line + change notice | Umweltbundesamt mit Daten der Messnetze der Länder und des Bundes + processing notice | with attribution |
| USGS | earthquakes | US public domain | USGS | yes |
| World Air Quality Index | stations outside our own networks | WAQI API terms: no redistribution | World Air Quality Index Project + originating agency | **own token only**, never via the shared proxy, never stored (no session cache, no offline copy); all originating agencies credited |
| OpenAQ | – | terms restrict similar services | – | **not used** |
| Leaflet 1.9.4 (unpkg, SRI-pinned) | map library | BSD-2-Clause | Leaflet | yes |

Removed on 2026-12-08: BigDataCloud reverse geocoding (Nominatim alone covers the need).

## Rules the code keeps

- Every source that contributes a value is named under the board, with its licence line.
- Proxy data routes answer only to the app's own origin. This keeps casual use out but is **not authentication** (a script can fake an Origin), so the HungaroMet map route stays off unless `OLM=on` is set in the family Worker, and must stay off in any public deployment.
- WAQI data is fetched with the user's own token and is never stored: not in the 10-minute session cache, not in the offline copy.
- Under the board the app says it filters, averages and classifies the data (change notice for CC BY, UBA and EFFIS).
- Nominatim is reached only through the proxy, which spaces requests and shares answers between users.
- Map tiles and API data are never pre-cached by the service worker.
