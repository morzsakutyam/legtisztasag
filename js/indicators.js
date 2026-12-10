// Indicator catalogue: what each value is, how to classify it, which reference applies.
// Thresholds come from rules/thresholds.json (versioned); nothing numeric is hard-coded here
// except CO and inversion helpers, which are documented inline.
const NEUTRAL = '#8a93b0';
const MODEL_ONLY = 'modell, nem mérés';
const NO_LIMIT = 'nincs egészségügyi határérték';

export const GROUPS = [
  ['pollutants', 'Mi van a levegőben?'],
  ['causes', 'Honnan jön a szennyezés?'],
  ['pollen', 'Pollen'],
  ['weather', 'Időjárás és légkör'],
  ['water', 'Víz: folyó és tenger'],
  ['background', 'Háttér']
];

// id, source ('air'|'wx'), group, Hungarian label, decimals, class family, tags, avg24 (show 24-h mean)
export const CATALOG = [
  ['pm2_5', 'air', 'pollutants', 'PM2,5 (finom por)', 0, 'eaqi', [], true],
  ['pm10', 'air', 'pollutants', 'PM10 (szálló por)', 0, 'eaqi', [], true],
  ['nitrogen_dioxide', 'air', 'pollutants', 'NO₂ (nitrogén-dioxid)', 0, 'eaqi', [], true],
  ['ozone', 'air', 'pollutants', 'O₃ (ózon)', 0, 'eaqi', [], false],
  ['sulphur_dioxide', 'air', 'pollutants', 'SO₂ (kén-dioxid)', 1, 'eaqi', [], true],
  ['carbon_monoxide', 'air', 'pollutants', 'CO (szén-monoxid)', 0, 'co', [], true],
  ['ammonia', 'air', 'pollutants', 'NH₃ (ammónia)', 1, null, [NO_LIMIT, 'másodlagos PM forrása'], false],
  ['non_methane_volatile_organic_compounds', 'air', 'pollutants', 'Illékony szerves anyagok (NMVOC)', 0, null, [NO_LIMIT], false],
  ['formaldehyde', 'air', 'pollutants', 'Formaldehid', 1, null, ['a WHO-érték beltéri irányérték', 'alacsony megbízhatóság'], false],
  ['peroxyacyl_nitrates', 'air', 'pollutants', 'PAN (nyári szmog, szemirritáló)', 1, null, [NO_LIMIT], false],
  ['nitrogen_monoxide', 'air', 'pollutants', 'NO (friss kipufogógáz)', 1, null, [NO_LIMIT], false],
  ['glyoxal', 'air', 'pollutants', 'Glioxál', 2, null, [NO_LIMIT, 'kutatási jelző'], false],
  ['residential_elementary_carbon', 'air', 'causes', 'Fűtési korom (fa, szén)', 1, null, ['otthoni fűtés füstje'], false],
  ['total_elementary_carbon', 'air', 'causes', 'Összes korom (fűtés + közlekedés)', 1, null, [], false],
  ['pm2_5_total_organic_matter', 'air', 'causes', 'Szerves anyag a PM2,5-ben', 1, null, ['nagy arány = füst'], false],
  ['secondary_inorganic_aerosol', 'air', 'causes', 'Másodlagos szervetlen aeroszol', 1, null, ['nagy arány = regionális szennyezés'], false],
  ['pm10_wildfires', 'air', 'causes', 'Erdőtűz-eredetű PM10', 1, null, [], false],
  ['dust', 'air', 'causes', 'Sivatagi por', 1, null, [], false],
  ['aerosol_optical_depth', 'air', 'causes', 'Aeroszol optikai mélység (pára, füst, por)', 2, null, ['teljes légoszlop'], false],
  ['sea_salt_aerosol', 'air', 'causes', 'Tengeri só', 1, null, ['szárazföld belsejében megbízhatatlan'], false],
  ['alder_pollen', 'air', 'pollen', 'Éger', 0, 'pollen', [], false],
  ['birch_pollen', 'air', 'pollen', 'Nyír', 0, 'pollen', [], false],
  ['grass_pollen', 'air', 'pollen', 'Fűfélék', 0, 'pollen', [], false],
  ['mugwort_pollen', 'air', 'pollen', 'Üröm', 0, 'pollen', [], false],
  ['olive_pollen', 'air', 'pollen', 'Olajfa', 0, 'pollen', ['nincs hivatalos osztály'], false],
  ['ragweed_pollen', 'air', 'pollen', 'Parlagfű', 0, 'pollen', [], false],
  ['temperature_2m', 'wx', 'weather', 'Hőmérséklet', 1, null, [], false],
  ['apparent_temperature', 'wx', 'weather', 'Hőérzet', 1, null, [], false],
  ['wet_bulb_temperature_2m', 'wx', 'weather', 'Nedves hőmérséklet (hőstressz)', 1, null, [], false],
  ['relative_humidity_2m', 'wx', 'weather', 'Relatív páratartalom', 0, 'rh', [], false],
  ['dew_point_2m', 'wx', 'weather', 'Harmatpont', 1, null, [], false],
  ['wind_speed_10m', 'wx', 'weather', 'Szél', 0, 'wind', [], false],
  ['wind_gusts_10m', 'wx', 'weather', 'Széllökés', 0, null, [], false],
  ['precipitation', 'wx', 'weather', 'Csapadék (óránként)', 1, null, ['kimossa a port'], false],
  ['snowfall', 'wx', 'weather', 'Havazás', 1, null, [], false],
  ['visibility', 'wx', 'weather', 'Látástávolság', 0, 'vis', [], false],
  ['cloud_cover', 'wx', 'weather', 'Felhőzet', 0, null, [], false],
  ['boundary_layer_height', 'wx', 'weather', 'Keveredési rétegvastagság', 0, 'blh', ['200 m alatt csapdázza a szennyezést'], false],
  ['inversion', 'wx', 'weather', 'Inverzió (850 hPa − talaj)', 1, 'inv', ['0 körül vagy pozitív = stabil, „fedő” a város felett'], false],
  ['cape', 'wx', 'weather', 'Zivatarenergia (CAPE)', 0, null, [], false],
  ['lightning_potential', 'wx', 'weather', 'Villámlási potenciál', 0, null, [], false],
  ['pressure_msl', 'wx', 'weather', 'Légnyomás (tengerszint)', 0, null, [], false],
  ['uv_index', 'air', 'background', 'UV-index', 1, 'uv', [], false],
  ['carbon_dioxide', 'air', 'background', 'CO₂ kint (a szellőztetés alapszintje)', 0, null, [NO_LIMIT], false],
  ['methane', 'air', 'background', 'Metán', 0, null, [NO_LIMIT, 'éghajlati jelző'], false],
  ['us_aqi', 'air', 'background', 'US AQI', 0, null, ['amerikai index, összevetéshez'], false],
  ['wave_height', 'sea', 'water', 'Hullámmagasság', 1, null, ['modell, nyílt víz'], false],
  ['wave_period', 'sea', 'water', 'Hullámperiódus', 0, null, [], false],
  ['sea_surface_temperature', 'sea', 'water', 'Tengervíz hőmérséklete', 1, null, [], false]
].map(([id, src, group, label, dec, cls, tags, avg24]) => ({ id, src, group, label, dec, cls, tags, avg24 }));

const UNITS_HU = { '°C': '°C', 'μg/m³': 'µg/m³', '%': '%', 'km/h': 'km/h', 'mm': 'mm', 'cm': 'cm', 'm': 'm', 'ppm': 'ppm', 'J/kg': 'J/kg', 'hPa': 'hPa', 'grains/m³': 'szem/m³', 'USAQI': '', 'EAQI': '' };
export const unitOf = (ind, data) => {
  if (ind.id === 'inversion') return '°C';
  const u = data[ind.src]?.units?.[ind.id];
  return UNITS_HU[u] ?? u ?? '';
};

function band(lower, v) { let i = 0; for (let k = 0; k < lower.length; k++) if (v >= lower[k]) i = k; return i; }

// text colour that stays readable on a band colour (white on the dark red and purple bands)
export function inkOn(hex) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex || ''));
  if (!m) return '#0b1433';
  const [r, g, b] = m.slice(1).map(x => { const c = parseInt(x, 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.18 ? '#fff' : '#0b1433';
}

// returns {color, text} or null
export function classify(ind, v, R) {
  if (v == null || !R) return null;
  const F = R.families;
  switch (ind.cls) {
    case 'eaqi': {
      const lb = F.eaqi.lowerBounds[ind.id]; if (!lb) return null;
      const i = band(lb, v); return { i, color: F.eaqi.colors[i], text: F.eaqi.categories[i] };
    }
    case 'co': { // relative to WHO 24 h (4 mg/m³) and legacy 8 h (10 mg/m³)
      const i = v < 1000 ? 0 : v < 2000 ? 1 : v < 4000 ? 2 : v < 10000 ? 3 : 4;
      return { i, color: F.eaqi.colors[i], text: ['jó', 'elfogadható', 'közepes', 'WHO felett', 'magas'][i] };
    }
    case 'pollen': {
      const lb = F.pollen.lowerBounds[ind.id];
      if (!lb) return { color: NEUTRAL, text: 'osztály nélkül' };
      if (v < lb[0]) return { i: 0, color: F.eaqi.colors[0], text: 'nincs' };
      const i = band(lb, v); return { i: i + 1, color: F.eaqi.colors[[1, 2, 3, 4][i]], text: F.pollen.categories[i] };
    }
    case 'uv': {
      const i = band(F.uv.lowerBounds, v);
      return { i, color: ['#50ccaa', '#f0e641', '#ff9a3c', '#ff5050', '#7d2181'][i], text: F.uv.categories[i] };
    }
    case 'blh': return v < 200 ? { color: '#ff5050', text: 'csapdázó' } : v < 500 ? { color: '#f0e641', text: 'alacsony' } : { color: '#50ccaa', text: 'jól keveredik' };
    case 'inv': return v > -3 ? { color: '#ff5050', text: 'erős stabilitás' } : v > -6 ? { color: '#f0e641', text: 'stabil' } : { color: '#50ccaa', text: 'normál' };
    case 'vis': return v < 1000 ? { color: '#f0e641', text: 'köd' } : null;
    case 'rh': return v > 85 ? { color: '#f0e641', text: 'párás: a szenzorok túlbecsülnek' } : null;
    case 'wind': return v < 10 ? { color: '#f0e641', text: 'gyenge, nem szellőzik a város' } : null;
    default: return null;
  }
}

// short reference line from the threshold families (WHO, EU, HU)
export function referenceText(id, R) {
  if (!R) return '';
  const F = R.families, parts = [];
  const avgHu = a => ({ '24h': '24 ó', '8h': '8 ó', '1h': '1 ó', year: 'év', 'peak-season': 'szezon', '30min': '30 perc' }[a] || a);
  const who = F.who2021.values.filter(x => x.pollutant === id && !x.legacy && x.avg !== 'year');
  if (who.length) parts.push('WHO ' + who.map(x => `${avgHu(x.avg)}: ${x.value}`).join(', '));
  const info = F.eu2024.information.find(x => x.pollutant === id), al = F.eu2024.alert.find(x => x.pollutant === id);
  if (info || al) parts.push(`EU tájékoztatás/riasztás: ${info?.value ?? '–'}/${al?.value ?? '–'} (${avgHu((al || info).avg)})`);
  const hu = F.hu_smog.levels.find(x => x.pollutant === id);
  if (hu) parts.push(`HU szmogriadó: ${hu.information}/${hu.alert} (${avgHu(hu.avg)})`);
  return parts.join(' · ');
}

export { MODEL_ONLY, NEUTRAL };
