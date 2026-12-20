/** Installationspfad, z. B. '' (Domain-Wurzel) oder '/klassenlive' (Unterordner). */
export const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');

export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(`${BASE}/api${path}`, {
    method,
    credentials: 'same-origin',
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* leer */
  }
  if (!res.ok) {
    const err = new Error(data?.error || `Fehler ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

let configPromise;
export const getConfig = () => (configPromise ||= api('/config'));

/** Adresse, die Schüler:innen erreichen können (für QR-Code und Anzeige). */
export function joinBase(config) {
  if (config?.publicUrl) return config.publicUrl.replace(/\/$/, '');
  if (config?.transport === 'poll') return window.location.origin + BASE;
  const { hostname, origin } = window.location;
  const local = ['localhost', '127.0.0.1', '::1'].includes(hostname);
  if (local && config?.lanUrls?.length) {
    // Im Entwicklungsmodus (Vite, Port 5173) zeigt der QR-Code auf den Vite-Port.
    const port = window.location.port;
    const u = new URL(config.lanUrls[0]);
    if (port) u.port = port;
    return u.origin;
  }
  return origin + BASE;
}

export const formatCode = (c) => (c ? `${String(c).slice(0, 3)} ${String(c).slice(3)}` : '');

/** Anonymes Teilnehmer-Token (funktioniert auch ohne HTTPS, anders als crypto.randomUUID). */
export function participantToken() {
  const KEY = 'klassenlive_token';
  let t = localStorage.getItem(KEY);
  if (!t || !/^[\w-]{16,64}$/.test(t)) {
    const bytes = crypto.getRandomValues(new Uint8Array(18));
    t = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(KEY, t);
  }
  return t;
}

export function newSlideId() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export const fmtDate = (ts) =>
  ts ? new Date(ts).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }) : '';
