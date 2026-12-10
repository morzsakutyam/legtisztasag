// Open-Meteo adapters: CAMS air quality (Europe ~10 km / global ~45 km) and weather.
// Free, keyless, CORS. Attribution: "Weather data by Open-Meteo.com" (CC BY 4.0),
// "Generated using Copernicus Atmosphere Monitoring Service information".
export const AIR_VARS = [
  'pm2_5', 'pm10', 'nitrogen_dioxide', 'ozone', 'sulphur_dioxide', 'carbon_monoxide', 'nitrogen_monoxide',
  'ammonia', 'non_methane_volatile_organic_compounds', 'formaldehyde', 'glyoxal', 'peroxyacyl_nitrates',
  'residential_elementary_carbon', 'total_elementary_carbon', 'pm2_5_total_organic_matter',
  'secondary_inorganic_aerosol', 'pm10_wildfires', 'dust', 'sea_salt_aerosol', 'aerosol_optical_depth',
  'alder_pollen', 'birch_pollen', 'grass_pollen', 'mugwort_pollen', 'olive_pollen', 'ragweed_pollen',
  'carbon_dioxide', 'methane', 'uv_index', 'uv_index_clear_sky',
  'european_aqi', 'european_aqi_pm2_5', 'european_aqi_pm10', 'european_aqi_nitrogen_dioxide',
  'european_aqi_ozone', 'european_aqi_sulphur_dioxide', 'us_aqi'
];

export const WX_VARS = [
  'temperature_2m', 'apparent_temperature', 'wet_bulb_temperature_2m', 'relative_humidity_2m', 'dew_point_2m',
  'wind_speed_10m', 'wind_gusts_10m', 'wind_direction_10m', 'precipitation', 'precipitation_probability',
  'snowfall', 'cloud_cover', 'visibility', 'pressure_msl', 'uv_index', 'is_day',
  'boundary_layer_height', 'temperature_850hPa', 'cape', 'lightning_potential'
];

const ll = p => `latitude=${p.lat.toFixed(4)}&longitude=${p.lon.toFixed(4)}`;

async function getJson(url, signal) {
  const t0 = performance.now();
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = await r.json();
  if (j.error) throw new Error(j.reason || 'API error');
  return { j, ms: Math.round(performance.now() - t0) };
}

// Open-Meteo writes every time stamp of a response with ONE fixed UTC offset (the one valid at request time),
// so across a DST change the local hours are off by one. Rewrite them as true wall-clock times of the place.
const fmtCache = new Map();
export function wallClock(times, offsetSec, tz) {
  if (!tz || !Array.isArray(times)) return times;
  let f = fmtCache.get(tz);
  if (!f) {
    try { f = new Intl.DateTimeFormat('sv-SE', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); }
    catch { return times; }   // unknown zone name: keep the API's strings
    fmtCache.set(tz, f);
  }
  return times.map(t => f.format(new Date(Date.parse(t + 'Z') - offsetSec * 1000)).replace(' ', 'T'));
}

// index of the hour that contains "now" in the place's local time strings
export function nowIndex(times, utcOffsetSec, tz) {
  const local = tz ? wallClock([new Date(Date.now() + utcOffsetSec * 1000).toISOString().slice(0, 16)], utcOffsetSec, tz)[0].slice(0, 13) + ':00'
    : new Date(Date.now() + utcOffsetSec * 1000).toISOString().slice(0, 13) + ':00';
  const i = times.indexOf(local);
  return i >= 0 ? i : Math.max(0, times.findIndex(t => t > local) - 1);
}

export async function fetchAir(p, signal) {
  const url = `https://air-quality-api.open-meteo.com/v1/air-quality?${ll(p)}&hourly=${AIR_VARS.join(',')}` +
    `&past_days=7&forecast_days=5&timezone=auto`;
  const { j, ms } = await getJson(url, signal);
  return { kind: 'model', source: 'CAMS (Open-Meteo)', ms, offset: j.utc_offset_seconds, tz: j.timezone,
    gridLat: j.latitude, gridLon: j.longitude, hourly: { ...j.hourly, time: wallClock(j.hourly.time, j.utc_offset_seconds, j.timezone) }, units: j.hourly_units };
}

// "Normal here at this time of year": PM2.5/PM10 means for the same ±15-day window in each of the
// last 5 years (CAMS, same grid). Cached in localStorage for 30 days per place.
const BASE_TTL = 30 * 864e5;
export async function fetchBaseline(p, signal, years = 5) {
  const key = `lt_base_${p.lat.toFixed(2)}_${p.lon.toFixed(2)}`;
  try {
    const c = JSON.parse(localStorage.getItem(key) || 'null');
    if (c && Date.now() < (c.exp || c.at + BASE_TTL)) return { ...c, cached: true };
  } catch { /* ignore */ }
  const t0 = performance.now(), now = new Date(), y0 = now.getUTCFullYear();
  const day = (y, off) => {
    const d = new Date(Date.UTC(y, now.getUTCMonth(), now.getUTCDate()) + off * 864e5);
    return d.toISOString().slice(0, 10);
  };
  const yrs = Array.from({ length: years }, (_, k) => y0 - 1 - k);
  // One year after the other, not all at once: archive calls weigh more against Open-Meteo's
  // free per-minute limit, and a burst of five can be refused (429).
  const res = [];
  for (const y of yrs) {
    if (signal?.aborted) break;
    try {
      res.push({ status: 'fulfilled', value: await getJson(
        `https://air-quality-api.open-meteo.com/v1/air-quality?${ll(p)}&hourly=pm2_5,pm10` +
        `&start_date=${day(y, -15)}&end_date=${day(y, 15)}&timezone=auto`, signal) });
    } catch (e) { res.push({ status: 'rejected', reason: e }); }
  }
  const mean = a => { const b = (a || []).filter(v => v != null); return b.length > 24 * 10 ? b.reduce((x, y) => x + y, 0) / b.length : null; };
  const perYear = res.map((r, k) => r.status === 'fulfilled'
    ? { year: yrs[k], pm2_5: mean(r.value.j.hourly.pm2_5), pm10: mean(r.value.j.hourly.pm10) } : null)
    .filter(x => x && x.pm2_5 != null);
  if (!perYear.length) throw new Error('nincs archív adat');
  const avg = id => perYear.reduce((s, x) => s + x[id], 0) / perYear.length;
  const out = { kind: 'model', source: 'CAMS archívum (Open-Meteo)', ms: Math.round(performance.now() - t0), at: Date.now(),
    years: perYear.map(x => x.year).sort(), perYear, pm2_5: avg('pm2_5'), pm10: avg('pm10'),
    exp: Date.now() + (perYear.length === years ? BASE_TTL : 864e5) };   // incomplete: try again tomorrow
  try { localStorage.setItem(key, JSON.stringify(out)); } catch { /* quota */ }
  return out;
}

export async function fetchWeather(p, signal) {
  const url = `https://api.open-meteo.com/v1/forecast?${ll(p)}&hourly=${WX_VARS.join(',')}` +
    `&daily=temperature_2m_mean,temperature_2m_max,temperature_2m_min,uv_index_max,sunrise,sunset` +
    `&past_days=2&forecast_days=7&timezone=auto`;
  const { j, ms } = await getJson(url, signal);
  return { kind: 'model', source: 'Időjárás-modell (Open-Meteo)', ms, offset: j.utc_offset_seconds, tz: j.timezone,
    elevation: j.elevation, hourly: { ...j.hourly, time: wallClock(j.hourly.time, j.utc_offset_seconds, j.timezone) }, daily: j.daily, units: j.hourly_units };
}
