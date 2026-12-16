// Lehrkraft-Authentifizierung: E-Mail + Passwort (scrypt), Sitzungs-Cookie (httpOnly).
import crypto from 'node:crypto';
import { db } from './db.js';
import { newId, sha256, RateLimiter } from './util.js';

const COOKIE = 'pp_auth';
const SESSION_DAYS = 30;
const loginLimiter = new RateLimiter(10, 15 * 60 * 1000); // 10 Versuche / 15 min je E-Mail
setInterval(() => loginLimiter.sweep(), 10 * 60 * 1000).unref();

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

function verifyPassword(pw, stored) {
  const [, saltB64, hashB64] = stored.split('$');
  const expected = Buffer.from(hashB64, 'base64');
  const actual = crypto.scryptSync(pw, Buffer.from(saltB64, 'base64'), expected.length);
  return crypto.timingSafeEqual(expected, actual);
}

export function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function teacherFromCookieHeader(header) {
  const token = parseCookies(header)[COOKIE];
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT t.id, t.email, t.name FROM auth_sessions s JOIN teachers t ON t.id = s.teacher_id
       WHERE s.token_hash = ? AND s.expires_at > ?`
    )
    .get(sha256(token), Date.now());
  return row || null;
}

function setAuthCookie(res, token) {
  const secure = process.env.COOKIE_SECURE === 'true' ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${COOKIE}=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secure}`
  );
}

function startSession(res, teacherId) {
  const token = crypto.randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO auth_sessions (token_hash, teacher_id, expires_at) VALUES (?, ?, ?)').run(
    sha256(token),
    teacherId,
    Date.now() + SESSION_DAYS * 86400 * 1000
  );
  setAuthCookie(res, token);
}

export function requireTeacher(req, res, next) {
  const teacher = teacherFromCookieHeader(req.headers.cookie);
  if (!teacher) return res.status(401).json({ error: 'Bitte zuerst anmelden.' });
  req.teacher = teacher;
  next();
}

const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

export function registerAuthRoutes(app) {
  app.get('/api/auth/me', (req, res) => {
    const t = teacherFromCookieHeader(req.headers.cookie);
    res.json({ teacher: t, registrationNeedsCode: Boolean(process.env.REGISTRATION_CODE) });
  });

  app.post('/api/auth/register', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const name = String(req.body?.name || '').trim().slice(0, 80);
    const password = String(req.body?.password || '');
    if (process.env.REGISTRATION_CODE && req.body?.registrationCode !== process.env.REGISTRATION_CODE)
      return res.status(403).json({ error: 'Der Registrierungscode ist falsch. Frag die Administration deiner Schule.' });
    if (!emailOk(email)) return res.status(400).json({ error: 'Bitte eine gültige E-Mail-Adresse eingeben.' });
    if (!name) return res.status(400).json({ error: 'Bitte einen Namen eingeben.' });
    if (password.length < 8) return res.status(400).json({ error: 'Das Passwort muss mindestens 8 Zeichen haben.' });
    if (db.prepare('SELECT 1 FROM teachers WHERE email = ?').get(email))
      return res.status(409).json({ error: 'Für diese E-Mail-Adresse gibt es schon ein Konto.' });
    const id = newId();
    db.prepare('INSERT INTO teachers (id, email, name, pw_hash, created_at) VALUES (?, ?, ?, ?, ?)').run(
      id,
      email,
      name,
      hashPassword(password),
      Date.now()
    );
    startSession(res, id);
    res.json({ teacher: { id, email, name } });
  });

  app.post('/api/auth/login', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    if (!loginLimiter.allow(email))
      return res.status(429).json({ error: 'Zu viele Versuche. Bitte in 15 Minuten erneut probieren.' });
    const row = db.prepare('SELECT * FROM teachers WHERE email = ?').get(email);
    if (!row || !verifyPassword(password, row.pw_hash))
      return res.status(401).json({ error: 'E-Mail oder Passwort ist falsch.' });
    startSession(res, row.id);
    res.json({ teacher: { id: row.id, email: row.email, name: row.name } });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = parseCookies(req.headers.cookie)[COOKIE];
    if (token) db.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').run(sha256(token));
    res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`);
    res.json({ ok: true });
  });
}
