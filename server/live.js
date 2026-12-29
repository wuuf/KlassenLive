// Live-Sitzungen: komplett im Arbeitsspeicher. Teilnehmende werden nur über ein zufälliges,
// anonymes Token aus dem Browser (localStorage) erkannt. Es werden keine IP-Adressen gespeichert.
// In der Datenbank landen ausschließlich aggregierte Ergebnisse (Zählwerte, Begriffe).
import { db } from './db.js';
import { newId, cleanText, RateLimiter } from './util.js';
import { INTERACTIVE, participantSlide } from './slides.js';
import { isProfane, matchesBlocklist } from './profanity.js';
import { teacherFromCookieHeader } from './auth.js';

const sessions = new Map(); // code -> LiveSession
const byPresentation = new Map(); // presentationId -> code
const submitLimiter = new RateLimiter(12, 10_000); // 12 Eingaben / 10 s je Token
const joinLimiter = new RateLimiter(20, 60_000); // 20 Beitrittsversuche / min je Verbindung
setInterval(() => { submitLimiter.sweep(); joinLimiter.sweep(); }, 60_000).unref();

const IDLE_MS = 12 * 3600 * 1000;
const ADJ = ['Blauer', 'Flinker', 'Schlauer', 'Mutiger', 'Fröhlicher', 'Wilder', 'Leiser', 'Grüner', 'Roter', 'Goldener', 'Starker', 'Schneller', 'Kluger', 'Bunter', 'Witziger', 'Ruhiger'];
const ANIMALS = ['Fuchs', 'Dachs', 'Luchs', 'Adler', 'Biber', 'Igel', 'Otter', 'Wal', 'Pinguin', 'Falke', 'Panda', 'Tiger', 'Koala', 'Delfin', 'Hirsch', 'Rabe'];
const funName = () => `${ADJ[Math.floor(Math.random() * ADJ.length)]} ${ANIMALS[Math.floor(Math.random() * ANIMALS.length)]}`;

export const wordKey = (w) => w.trim().toLocaleLowerCase('de-DE').replace(/\s+/g, ' ');

function emptyResult(slide) {
  switch (slide.type) {
    case 'wordcloud':
      return { words: {}, blocked: [], respondents: 0, total: 0 };
    case 'poll':
      return { counts: slide.options.map(() => 0), respondents: 0 };
    case 'ranking':
      return { points: slide.items.map(() => 0), firsts: slide.items.map(() => 0), respondents: 0 };
    case 'scale':
      return { statements: slide.statements.map(() => ({ counts: Array(slide.max - slide.min + 1).fill(0), sum: 0, n: 0 })), respondents: 0 };
    default:
      return null;
  }
}

function newCode() {
  for (let i = 0; i < 1000; i++) {
    const c = String(Math.floor(100000 + Math.random() * 900000));
    if (!sessions.has(c)) return c;
  }
  throw new Error('Kein freier Code');
}

class LiveSession {
  constructor({ teacherId, presentationId, title, data }) {
    this.id = newId();
    this.code = newCode();
    this.teacherId = teacherId;
    this.presentationId = presentationId;
    this.title = title;
    this.theme = data.theme;
    this.fontScale = data.fontScale;
    this.settings = data.settings;
    this.slides = data.slides;
    this.current = 0;
    this.pace = 'teacher';
    this.state = {};
    this.results = {};
    for (const s of this.slides) {
      this.state[s.id] = { locked: false, hidden: false, revealed: false, timerEnd: null, openedAt: null };
      this.results[s.id] = emptyResult(s);
    }
    this.state[this.slides[0].id].openedAt = Date.now();
    this.participants = new Map(); // token -> { nick, answers: {slideId: value}, score }
    this.timers = new Map();
    this.startedAt = Date.now();
    this.lastActivity = Date.now();
    this.ended = false;
    db.prepare(
      `INSERT INTO live_sessions (id, code, presentation_id, teacher_id, title, snapshot, results, participants, started_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
    ).run(this.id, this.code, presentationId, teacherId, title, JSON.stringify({ theme: this.theme, fontScale: this.fontScale, slides: this.slides }), JSON.stringify(this.results), this.startedAt);
  }

  slide(id) { return this.slides.find((s) => s.id === id); }
  get currentSlide() { return this.slides[this.current]; }

  leaderboard(limit = 10) {
    return [...this.participants.values()]
      .filter((p) => p.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((p) => ({ nick: p.nick, score: p.score }));
  }

  presenterState() {
    return {
      code: this.code, id: this.id, title: this.title, current: this.current, pace: this.pace,
      state: this.state, results: this.results, participantCount: this.participants.size,
      leaderboard: this.leaderboard(), serverNow: Date.now(), ended: this.ended,
    };
  }

  /** Persönliche Sicht für ein Teilnehmer-Token. */
  participantState(token) {
    const p = this.participants.get(token);
    const visible = this.pace === 'self'
      ? this.slides.filter((s) => INTERACTIVE.has(s.type))
      : [this.currentSlide];
    const slides = visible.map((s) => {
      const st = this.state[s.id];
      const out = { ...participantSlide(s), locked: st.locked, timerRemaining: st.timerEnd ? Math.max(0, st.timerEnd - Date.now()) : null };
      if (s.type === 'poll' && s.correct.length && st.revealed) out.correct = s.correct;
      if (s.type === 'leaderboard') {
        out.leaderboard = this.leaderboard();
        if (p) out.myScore = p.score;
      }
      return out;
    });
    return {
      title: this.title, theme: this.theme, pace: this.pace, slides, currentId: this.currentSlide.id,
      myAnswers: p?.answers || {}, nick: p?.nick || null, allowNicknames: this.settings.allowNicknames,
      ended: this.ended,
    };
  }

  persist() {
    if (this._persistTimer) return;
    this._persistTimer = setTimeout(() => {
      this._persistTimer = null;
      this.flush();
    }, 1500);
  }

  flush() {
    db.prepare('UPDATE live_sessions SET results = ?, participants = ? WHERE id = ?').run(
      JSON.stringify(this.results), this.participants.size, this.id
    );
  }
}

/** Beendet laufende Sitzung einer Präsentation oder liefert sie zurück; startet sonst eine neue. */
export function startOrGetSession({ teacherId, presentationId, title, data, restart = false }) {
  const existing = sessions.get(byPresentation.get(presentationId));
  if (existing && !existing.ended && !restart) return existing;
  if (existing) endSession(existing);
  const s = new LiveSession({ teacherId, presentationId, title, data });
  sessions.set(s.code, s);
  byPresentation.set(presentationId, s.code);
  return s;
}

export function activeSessionForPresentation(presentationId) {
  const s = sessions.get(byPresentation.get(presentationId));
  return s && !s.ended ? s : null;
}

let io; // wird in attachRealtime gesetzt

function endSession(s) {
  if (s.ended) return;
  s.ended = true;
  for (const t of s.timers.values()) clearTimeout(t);
  clearTimeout(s._persistTimer);
  s._persistTimer = null;
  s.flush();
  db.prepare('UPDATE live_sessions SET ended_at = ? WHERE id = ?').run(Date.now(), s.id);
  sessions.delete(s.code);
  if (byPresentation.get(s.presentationId) === s.code) byPresentation.delete(s.presentationId);
  s.participants.clear(); // Tokens & Antworten verwerfen (Datensparsamkeit)
  io?.to(`s:${s.code}`).emit('ended');
  io?.to(`p:${s.code}`).emit('pstate', { ...s.presenterState(), ended: true });
}

/** Beendet alle laufenden Sitzungen einer Lehrkraft (Konto gesperrt oder gelöscht). */
export function endSessionsOfTeacher(teacherId) {
  for (const s of [...sessions.values()]) if (s.teacherId === teacherId) endSession(s);
}

setInterval(() => {
  for (const s of sessions.values()) if (Date.now() - s.lastActivity > IDLE_MS) endSession(s);
}, 10 * 60 * 1000).unref();

// ---------- Broadcasts (gebündelt, damit 40+ gleichzeitige Eingaben die Clients nicht fluten) ----------

function schedulePresenterUpdate(s) {
  if (s._pTimer) return;
  s._pTimer = setTimeout(() => {
    s._pTimer = null;
    io.to(`p:${s.code}`).emit('pstate', s.presenterState());
  }, 80);
}

async function broadcastParticipants(s) {
  const sockets = await io.in(`s:${s.code}`).fetchSockets();
  for (const sock of sockets) sock.emit('state', s.participantState(sock.data.token));
}

function changed(s, { participants = false } = {}) {
  s.lastActivity = Date.now();
  schedulePresenterUpdate(s);
  if (participants) broadcastParticipants(s);
}

function setTimer(s, slideId, seconds) {
  const st = s.state[slideId];
  clearTimeout(s.timers.get(slideId));
  s.timers.delete(slideId);
  if (!seconds) {
    st.timerEnd = null;
    return;
  }
  st.timerEnd = Date.now() + seconds * 1000;
  st.locked = false;
  s.timers.set(slideId, setTimeout(() => {
    st.locked = true;
    st.timerEnd = null;
    s.timers.delete(slideId);
    changed(s, { participants: true });
  }, seconds * 1000));
}

// ---------- Antworten verarbeiten ----------

function handleSubmit(s, token, slideId, value) {
  const slide = s.slide(slideId);
  if (!slide || !INTERACTIVE.has(slide.type)) return { error: 'Diese Folie nimmt keine Antworten an.' };
  if (s.pace === 'teacher' && s.currentSlide.id !== slideId) return { error: 'Diese Frage ist gerade nicht aktiv.' };
  const st = s.state[slideId];
  if (st.locked) return { error: 'Die Abstimmung ist geschlossen.' };
  const p = s.participants.get(token);
  if (!p) return { error: 'Bitte neu beitreten.' };
  const r = s.results[slideId];

  switch (slide.type) {
    case 'wordcloud': {
      const already = p.answers[slideId] || [];
      if (already.length >= slide.maxEntries) return { error: 'Du hast schon alle Begriffe abgeschickt.' };
      const words = (Array.isArray(value) ? value : [value])
        .map((w) => cleanText(w, slide.maxLength).trim().replace(/\s+/g, ' '))
        .filter(Boolean)
        .slice(0, slide.maxEntries - already.length);
      if (!words.length) return { error: 'Bitte einen Begriff eingeben.' };
      const rejected = [];
      const accepted = [];
      for (const w of words) {
        const key = wordKey(w);
        const bad = s.settings.profanityFilter ? isProfane(w, s.settings.blocklist) : matchesBlocklist(w, s.settings.blocklist);
        if (bad) { rejected.push(w); continue; }
        if (r.blocked.includes(key)) { rejected.push(w); continue; }
        accepted.push(w);
        if (!r.words[key]) r.words[key] = { text: w, count: 0 };
        r.words[key].count++;
        r.total++;
      }
      if (accepted.length) {
        if (!already.length) r.respondents++;
        p.answers[slideId] = [...already, ...accepted];
      }
      if (!accepted.length) return { error: rejected.length > 1 ? 'Diese Begriffe sind nicht erlaubt.' : 'Dieser Begriff ist nicht erlaubt.' };
      return { ok: true, rejected };
    }
    case 'poll': {
      if (p.answers[slideId]) return { error: 'Du hast schon abgestimmt.' };
      let picks = (Array.isArray(value) ? value : [value]).map(Number).filter((i) => Number.isInteger(i) && i >= 0 && i < slide.options.length);
      picks = [...new Set(picks)];
      if (!slide.multiple) picks = picks.slice(0, 1);
      if (!picks.length) return { error: 'Bitte eine Antwort auswählen.' };
      for (const i of picks) r.counts[i]++;
      r.respondents++;
      p.answers[slideId] = picks;
      if (slide.correct.length) {
        const ok = picks.length === slide.correct.length && picks.every((i) => slide.correct.includes(i));
        if (ok) {
          const secs = (Date.now() - (st.openedAt || Date.now())) / 1000;
          p.score += 100 + Math.max(0, Math.round(50 - secs));
        }
      }
      return { ok: true };
    }
    case 'ranking': {
      if (p.answers[slideId]) return { error: 'Du hast schon abgestimmt.' };
      const order = (Array.isArray(value) ? value : []).map(Number);
      const n = slide.items.length;
      const valid = order.length === n && new Set(order).size === n && order.every((i) => Number.isInteger(i) && i >= 0 && i < n);
      if (!valid) return { error: 'Bitte alle Elemente in eine Reihenfolge bringen.' };
      order.forEach((item, place) => { r.points[item] += n - place; });
      r.firsts[order[0]]++;
      r.respondents++;
      p.answers[slideId] = order;
      return { ok: true };
    }
    case 'scale': {
      if (p.answers[slideId]) return { error: 'Du hast schon abgestimmt.' };
      const vals = Array.isArray(value) ? value.map(Number) : [];
      if (vals.length !== slide.statements.length || !vals.every((v) => Number.isInteger(v) && v >= slide.min && v <= slide.max))
        return { error: 'Bitte alle Aussagen bewerten.' };
      vals.forEach((v, i) => {
        const sr = r.statements[i];
        sr.counts[v - slide.min]++;
        sr.sum += v;
        sr.n++;
      });
      r.respondents++;
      p.answers[slideId] = vals;
      return { ok: true };
    }
  }
  return { error: 'Unbekannter Folientyp.' };
}

// ---------- Socket.io ----------

export function attachRealtime(server) {
  io = server;

  io.on('connection', (socket) => {
    // --- Präsentator:in ---
    socket.on('presenter:join', ({ code } = {}, ack) => {
      const teacher = teacherFromCookieHeader(socket.handshake.headers.cookie);
      const s = sessions.get(String(code));
      if (!teacher || !s || s.teacherId !== teacher.id) return ack?.({ error: 'Sitzung nicht gefunden.' });
      socket.data.presenterOf = s.code;
      socket.join(`p:${s.code}`);
      ack?.({ ok: true, slides: s.slides, theme: s.theme, fontScale: s.fontScale, settings: s.settings, state: s.presenterState() });
    });

    const withOwnSession = (handler) => (payload = {}, ack) => {
      const s = sessions.get(socket.data.presenterOf);
      if (!s) return ack?.({ error: 'Sitzung ist beendet.' });
      try {
        handler(s, payload);
        ack?.({ ok: true });
      } catch (e) {
        ack?.({ error: e.message });
      }
    };

    socket.on('presenter:goto', withOwnSession((s, { index }) => {
      const i = Number(index);
      if (!Number.isInteger(i) || i < 0 || i >= s.slides.length) return;
      s.current = i;
      const st = s.state[s.slides[i].id];
      if (!st.openedAt) st.openedAt = Date.now();
      changed(s, { participants: true });
    }));

    socket.on('presenter:pace', withOwnSession((s, { pace }) => {
      s.pace = pace === 'self' ? 'self' : 'teacher';
      changed(s, { participants: true });
    }));

    socket.on('presenter:slideState', withOwnSession((s, { slideId, patch = {} }) => {
      const st = s.state[slideId];
      if (!st) return;
      for (const k of ['locked', 'hidden', 'revealed']) if (k in patch) st[k] = Boolean(patch[k]);
      if (patch.locked === true) setTimer(s, slideId, null);
      changed(s, { participants: true });
    }));

    socket.on('presenter:timer', withOwnSession((s, { slideId, seconds }) => {
      if (!s.state[slideId]) return;
      const secs = Math.max(0, Math.min(3600, Math.floor(Number(seconds) || 0)));
      setTimer(s, slideId, secs || null);
      changed(s, { participants: true });
    }));

    socket.on('presenter:removeWord', withOwnSession((s, { slideId, key }) => {
      const r = s.results[slideId];
      if (!r || !r.words) return;
      const k = wordKey(String(key || ''));
      if (r.words[k]) {
        r.total -= r.words[k].count;
        delete r.words[k];
      }
      if (!r.blocked.includes(k)) r.blocked.push(k);
      s.persist();
      changed(s);
    }));

    socket.on('presenter:unblockWord', withOwnSession((s, { slideId, key }) => {
      const r = s.results[slideId];
      if (!r || !r.blocked) return;
      r.blocked = r.blocked.filter((k) => k !== key);
      s.persist();
      changed(s);
    }));

    socket.on('presenter:reset', withOwnSession((s, { slideId }) => {
      const slide = s.slide(slideId);
      if (!slide) return;
      const blocked = s.results[slideId]?.blocked;
      s.results[slideId] = emptyResult(slide);
      if (blocked) s.results[slideId].blocked = blocked;
      for (const p of s.participants.values()) delete p.answers[slideId];
      s.persist();
      changed(s, { participants: true });
    }));

    socket.on('presenter:end', withOwnSession((s) => endSession(s)));

    // --- Teilnehmer:in ---
    socket.on('participant:join', ({ code, token, nick } = {}, ack) => {
      if (!joinLimiter.allow(socket.id)) return ack?.({ error: 'Zu viele Versuche. Bitte kurz warten.' });
      const s = sessions.get(String(code || '').replace(/\D/g, ''));
      if (!s) return ack?.({ error: 'Zu diesem Code gibt es keine laufende Präsentation.' });
      if (typeof token !== 'string' || !/^[\w-]{16,64}$/.test(token)) return ack?.({ error: 'Ungültige Sitzung. Bitte Seite neu laden.' });
      let p = s.participants.get(token);
      if (!p) {
        if (s.participants.size >= 500) return ack?.({ error: 'Diese Sitzung ist voll.' });
        p = { nick: funName(), answers: {}, score: 0 };
        s.participants.set(token, p);
      }
      if (s.settings.allowNicknames && nick) {
        const n = cleanText(nick, 20).trim();
        if (n && !isProfane(n, s.settings.blocklist)) p.nick = n;
      }
      socket.data.token = token;
      socket.data.code = s.code;
      socket.join(`s:${s.code}`);
      changed(s);
      ack?.({ ok: true, state: s.participantState(token) });
    });

    socket.on('participant:nick', ({ nick } = {}, ack) => {
      const s = sessions.get(socket.data.code);
      const p = s?.participants.get(socket.data.token);
      if (!s || !p || !s.settings.allowNicknames) return ack?.({ error: 'Nicht möglich.' });
      const n = cleanText(nick, 20).trim();
      if (!n) return ack?.({ error: 'Bitte einen Namen eingeben.' });
      if (isProfane(n, s.settings.blocklist)) return ack?.({ error: 'Dieser Name ist nicht erlaubt.' });
      p.nick = n;
      changed(s);
      ack?.({ ok: true, state: s.participantState(socket.data.token) });
    });

    socket.on('participant:submit', ({ slideId, value } = {}, ack) => {
      const s = sessions.get(socket.data.code);
      const token = socket.data.token;
      if (!s || !token) return ack?.({ error: 'Bitte neu beitreten.' });
      if (!submitLimiter.allow(token)) return ack?.({ error: 'Langsam! Bitte kurz warten.' });
      const res = handleSubmit(s, token, String(slideId), value);
      if (res.ok) {
        s.persist();
        changed(s);
      }
      ack?.({ ...res, state: s.participantState(token) });
    });
  });
}

export function liveInfo(code) {
  return sessions.get(code) || null;
}
