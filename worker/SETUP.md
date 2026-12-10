# Setting up the Légtisztaság proxy (Cloudflare Worker, free)

About 10 minutes. No credit card, no installation, all in the browser.
The proxy fetches the sources a web page can't call directly (HungaroMet stations, Meteoalarm warnings,
HungaroMet open-data files, German UBA stations), caches them, and limits requests per visitor. It stores nothing about you.

## 1. Create the account (you)
1. Open **https://dash.cloudflare.com/sign-up**.
2. Enter your email and a new password, then confirm the email Cloudflare sends you.
3. If it asks what you want to do, skip or choose the free plan. You do **not** need to add a website/domain.

## 2. Create the Worker
1. In the dashboard menu choose **Compute (Workers) → Workers & Pages** → **Create** → **Create Worker** (or "Start with Hello World").
2. Name it **`legtisztasag`** → **Deploy**. Cloudflare gives it an address like
   `https://legtisztasag.<your-subdomain>.workers.dev`.
3. Click **Edit code**. Delete everything in the editor, paste the whole content of
   [`worker.js`](worker.js), then click **Deploy**.
4. Open `https://legtisztasag.<your-subdomain>.workers.dev/health` — you should see `"ok": true`.

## 3. Settings (Worker → Settings → Variables and Secrets → Add)
| Name | Value | Why |
|---|---|---|
| `OLM` | `on` | Turns on the HungaroMet station map. Its licence is still pending, so this is for **family use only**. Leave it out in a public copy. |
| `ALLOWED_ORIGINS` | the app's web address, e.g. `https://yourname.github.io` | Only your app may use the proxy. Add it once the app is online (step 10 of the plan). `localhost:8791` always works. |
| `WAQI_TOKEN` (type **Secret**) | your own free token from aqicn.org/data-platform/token | Optional. Shows the nearest WAQI station where no own network reaches (e.g. abroad). The token stays inside the Worker; answers are fetched live and never stored (WAQI terms). For a private copy only: in a public copy every visitor would use your token. |

Click **Deploy** (or Save) after adding them.

## 4. Optional: shared cache (KV)
Speeds things up when family members are in different places and keeps upstream calls minimal.
1. **Storage & Databases → KV → Create** a namespace called `legtisztasag-cache`.
2. Worker → **Settings → Bindings → Add → KV namespace**: variable name **`CACHE`**, namespace `legtisztasag-cache` → Deploy.
3. `/health` now shows `"kv": true`.

## 5. Connect the app
Either way, the public code stays free of your address:
- **Your own private copy, served by this Worker (recommended).** Add two variables: `APP_SOURCE` = where the
  public app files are online (e.g. `https://yourname.github.io/legtisztasag`) and `APP_PATH` = a random
  private path such as `/f-k3x9q2w7` (letters, digits, `-` or `_`, at least 6 characters). Your copy is then at
  `https://legtisztasag.<your-subdomain>.workers.dev/f-k3x9q2w7/`; the Worker answers `js/config.js` there with
  its own address, so official stations and warnings work. Share that link only privately. Search engines are
  told not to index it, and `/health` never shows it.
- **A copy you host yourself:** put the Worker address in `js/config.js` of that copy, or on one device in
  **Beállítások → Proxy**, and add the copy's address to `ALLOWED_ORIGINS`.
## Free-plan limits (more than enough for a family)
100,000 Worker requests per day; KV: 100,000 reads and 1,000 writes per day. The proxy caches each source
for 10–15 minutes, so a whole family uses a few hundred requests a day.

## Routes
| Path | Source | Cache |
|---|---|---|
| `/health` | status, version, which routes are on | – |
| `<APP_PATH>/…` | your private copy of the app (only if `APP_PATH` and `APP_SOURCE` are set) | 5 min |
| `/meteoalarm/<country>` | Meteoalarm warnings, e.g. `hungary`, `italy`, `slovenia`, `austria` | 15 min |
| `/hungaromet/stations` | HungaroMet air-quality stations with index colour (needs `OLM=on`) | 10 min |
| `/odp/weather/…`, `/odp/climate/…` | HungaroMet open-data files (warnings, UV, observations) | 10 min |
| `/uba/stations` | Umweltbundesamt (Germany) station list, compacted to `[code, name, lat, lon]` | 24 h |
| `/uba/airquality/<DExx000>` | one UBA station's hourly values, yesterday to tomorrow | 15 min |
| `/waqi/<lat>,<lon>` | nearest WAQI station, coordinates rounded to 2 decimals (needs `WAQI_TOKEN`) | none (live) |

Updating later: open the Worker → Edit code → paste the new `worker.js` → Deploy.
