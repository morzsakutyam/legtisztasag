// Sensor.Community community sensors (last ~5 min). Free, keyless, CORS.
// Data: Open Database License (ODbL) – attribution "Sensor.Community".
// Kept as its own line: never blended with official or model values (audit D4.2).
function km(a, b) {
  const R = 6371, d = Math.PI / 180;
  const x = (b.lon - a.lon) * d * Math.cos(((a.lat + b.lat) / 2) * d), y = (b.lat - a.lat) * d;
  return Math.sqrt(x * x + y * y) * R;
}
const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

export async function fetchSensors(p, signal, radiusKm = 5) {
  const t0 = performance.now();
  const r = await fetch(`https://data.sensor.community/airrohr/v1/filter/area=${p.lat.toFixed(4)},${p.lon.toFixed(4)},${radiusKm}`, { signal });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const rows = await r.json();
  const ms = Math.round(performance.now() - t0);
  const pm = new Map(), rh = new Map();
  for (const row of rows) {
    if (row.location?.indoor) continue;
    const loc = { lat: +row.location.latitude, lon: +row.location.longitude };
    const v = Object.fromEntries(row.sensordatavalues.map(x => [x.value_type, parseFloat(x.value)]));
    const base = { id: row.sensor.id, type: row.sensor.sensor_type?.name, dist: km(p, loc), time: row.timestamp, lat: loc.lat, lon: loc.lon };
    if (Number.isFinite(v.P2) && v.P2 >= 0 && v.P2 < 1000) {
      const prev = pm.get(base.id);
      if (!prev || prev.time < base.time) pm.set(base.id, { ...base, pm25: v.P2, pm10: Number.isFinite(v.P1) ? v.P1 : null });
    }
    if (Number.isFinite(v.humidity) && v.humidity > 0 && v.humidity <= 100) rh.set(base.id, { ...base, rh: v.humidity });
  }
  const list = [...pm.values()].sort((a, b) => a.dist - b.dist);
  const near = list.filter(s => s.dist <= 3);
  const use = near.length >= 3 ? near : list;          // prefer ≤3 km when there are enough sensors
  const p25 = use.map(s => s.pm25), p10 = use.map(s => s.pm10).filter(v => v != null);
  const rhMed = median([...rh.values()].filter(s => s.dist <= radiusKm).map(s => s.rh));
  const newest = list.reduce((m, s) => (s.time > m ? s.time : m), '');
  return {
    kind: 'community', source: 'Sensor.Community', ms, radiusKm: use === near ? 3 : radiusKm,
    count: use.length, countAll: list.length,
    pm25: median(p25), pm25Min: p25.length ? Math.min(...p25) : null, pm25Max: p25.length ? Math.max(...p25) : null,
    pm10: median(p10), rh: rhMed, humid: rhMed != null && rhMed > 85,
    types: [...new Set(use.map(s => s.type).filter(Boolean))],
    time: newest ? newest.replace(' ', 'T') + 'Z' : null,   // API timestamps are UTC
    sensors: list.slice(0, 30)
  };
}
