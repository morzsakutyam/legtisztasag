// The app's Cloudflare Worker proxy. The default address comes from config.js (empty in the public code);
// a device can override it in Beállítások → Proxy. Empty = proxy sources switched off.
import { DEFAULT_PROXY } from './config.js';
export { DEFAULT_PROXY };

export function proxyBase(profile) {
  return String(profile?.proxy || DEFAULT_PROXY || '').trim().replace(/\/+$/, '');
}

export async function proxyGet(profile, path, signal, as = 'json') {
  const base = proxyBase(profile);
  if (!base) throw new Error('nincs proxy beállítva');
  const t0 = performance.now();
  const r = await fetch(base + path, { signal });
  if (!r.ok) {
    let msg = `HTTP ${r.status}`;
    try { msg = (await r.json()).error || msg; } catch { /* not json */ }
    throw new Error(msg);
  }
  const body = as === 'json' ? await r.json() : as === 'text' ? await r.text() : await r.arrayBuffer();
  return { body, ms: Math.round(performance.now() - t0), cache: r.headers.get('X-Cache'), age: +r.headers.get('X-Upstream-Age') || 0 };
}

export async function fetchProxyHealth(profile, signal) {
  const { body, ms } = await proxyGet(profile, '/health', signal);
  return { ms, version: body.version, kv: body.kv, routes: body.routes };
}
