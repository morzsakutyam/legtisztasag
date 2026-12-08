// Deployment setting: the only line that differs between copies of the app.
// The public code ships with it empty, so the public version uses nobody's proxy: it works with the
// sources it can call directly, and official stations / weather warnings that need a proxy are hidden.
// A private copy fills in the address of its own proxy (worker/worker.js on Cloudflare, see worker/SETUP.md),
// e.g. 'https://levego-proxy.<you>.workers.dev'.
export const DEFAULT_PROXY = '';
