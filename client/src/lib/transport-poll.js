// Echtzeit ohne WebSockets (PHP / Shared Hosting): Das Gerät fragt regelmäßig beim Server nach.
// Bietet dieselbe Schnittstelle wie ein Socket.io-Client (on, once, emit, timeout().emit, close),
// damit die Seiten unverändert bleiben.
import { BASE } from './api.js';

const PRESENTER_MS = 700;
const PARTICIPANT_MS = 1500;

class PollingSocket {
  constructor() {
    this.handlers = {};
    this.connected = false;
    this.closed = false;
    this.role = null;
    this.code = null;
    this.token = null;
    this.v = 0;
    this.pv = 0;
    this.last = null;
    this.timer = null;
    setTimeout(() => this._setConnected(true), 0);
  }

  on(ev, fn) {
    (this.handlers[ev] ||= []).push(fn);
    return this;
  }

  once(ev, fn) {
    const wrap = (...a) => {
      this.off(ev, wrap);
      fn(...a);
    };
    return this.on(ev, wrap);
  }

  off(ev, fn) {
    this.handlers[ev] = (this.handlers[ev] || []).filter((h) => h !== fn);
    return this;
  }

  _fire(ev, ...args) {
    for (const h of [...(this.handlers[ev] || [])]) h(...args);
  }

  _setConnected(on) {
    if (this.closed || on === this.connected) return;
    this.connected = on;
    this._fire(on ? 'connect' : 'disconnect');
  }

  async _post(event, payload, ms = 10000) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms);
    try {
      const res = await fetch(`${BASE}/api/rt`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event, payload }),
        signal: ctrl.signal,
      });
      const data = await res.json();
      this._setConnected(true);
      return data;
    } catch (e) {
      this._setConnected(false);
      throw e;
    } finally {
      clearTimeout(t);
    }
  }

  async _call(event, payload = {}, ms) {
    const full = { ...payload };
    if (this.code && !full.code) full.code = this.code;
    if (this.token && !full.token) full.token = this.token;
    const res = await this._post(event, full, ms);
    if (event === 'presenter:join' && res.ok) {
      this.role = 'p';
      this.code = String(full.code);
      this.v = res.state.version;
      this.last = res.state;
      this._loop();
    } else if (event === 'participant:join' && res.ok) {
      this.role = 's';
      this.code = String(full.code).replace(/\D/g, '');
      this.token = full.token;
      this.pv = res.state.pversion;
      this._loop();
    } else if (this.role === 'p' && res.ok) {
      this._pollNow();
    }
    return res;
  }

  emit(event, payload, cb) {
    this._call(event, payload).then((r) => cb?.(r), () => cb?.({ error: 'Keine Verbindung zum Server.' }));
    return this;
  }

  timeout(ms) {
    return {
      emit: (event, payload, cb) => {
        this._call(event, payload, ms).then((r) => cb?.(null, r), (e) => cb?.(e));
      },
    };
  }

  _loop() {
    clearTimeout(this.timer);
    if (this.closed) return;
    this.timer = setTimeout(() => this._pollNow(), this.role === 'p' ? PRESENTER_MS : PARTICIPANT_MS);
  }

  async _pollNow() {
    clearTimeout(this.timer);
    if (this.closed || !this.role) return;
    if (this.busy) {
      this.again = true;
      return;
    }
    this.busy = true;
    try {
      if (this.role === 'p') {
        const r = await this._post('presenter:poll', { code: this.code, v: this.v });
        if (r.state) {
          if (r.state.version) this.v = r.state.version;
          this.last = { ...(this.last || {}), ...r.state };
          this._fire('pstate', this.last);
        } else if (r.unchanged && this.last && r.participantCount !== this.last.participantCount) {
          this.last = { ...this.last, participantCount: r.participantCount, serverNow: r.serverNow };
          this._fire('pstate', this.last);
        }
      } else {
        const r = await this._post('participant:poll', { code: this.code, token: this.token, pv: this.pv });
        if (r.ended) {
          this._fire('ended');
          this.closed = true;
          return;
        }
        if (r.rejoin) {
          this.role = null;
          this._fire('connect');
          return;
        }
        if (r.state) {
          this.pv = r.state.pversion;
          this._fire('state', r.state);
        }
      }
    } catch {
      /* Verbindung weg: nächster Versuch im normalen Takt */
    } finally {
      this.busy = false;
    }
    if (this.again) {
      this.again = false;
      this._pollNow();
    } else this._loop();
  }

  close() {
    this.closed = true;
    clearTimeout(this.timer);
  }
}

export function connect() {
  return new PollingSocket();
}
