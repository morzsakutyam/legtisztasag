// Per-device profile. Nothing leaves the browser.
const KEY = 'lt_profile_v1';
const DEFAULTS = {
  place: null,            // {name, label, lat, lon, cc, tz}
  favourites: [],         // same shape as place
  level: 'ovatos',        // 'ovatos' | 'hivatalos'
  sensitive: false,
  pollen: [],             // species the user reacts to; empty = show all
  people: 2,              // people at home (0/1/2+)
  theme: 'auto'           // 'auto' | 'light' | 'dark'
};

export function loadProfile() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; }
  catch { return { ...DEFAULTS }; }
}

export function saveProfile(p) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* private mode: keep in memory */ }
}

export const samePlace = (a, b) => a && b && Math.abs(a.lat - b.lat) < 0.005 && Math.abs(a.lon - b.lon) < 0.005;
