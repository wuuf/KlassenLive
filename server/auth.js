// Lehrkraft-Authentifizierung: E-Mail + Passwort (scrypt), Sitzungs-Cookie (httpOnly).
import crypto from 'node:crypto';
import { db, getSetting } from './db.js';
import { newId, sha256, cleanText, RateLimiter } from './util.js';

const COOKIE = 'pp_auth';
const SESSION_DAYS = 30;
export const loginLimiter = new RateLimiter(10, 15 * 60 * 1000); // 10 Versuche / 15 min je E-Mail
setInterval(() => loginLimiter.sweep(), 10 * 60 * 1000).unref();

export function hashPassword(pw) {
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
      `SELECT t.* FROM auth_sessions s JOIN teachers t ON t.id = s.teacher_id
       WHERE s.token_hash = ? AND s.expires_at > ? AND t.active = 1`
    )
    .get(sha256(token), Date.now());
  return row ? teacherJson(row) : null;
}

const teacherJson = (row) => ({
  id: row.id, email: row.email, name: row.name, role: row.role, mustChangePassword: Boolean(row.must_change_pw),
});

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

/** Angemeldet, aber evtl. noch mit vorläufigem Passwort (nur für die eigenen Kontofunktionen). */
function requireLogin(req, res, next) {
  const teacher = teacherFromCookieHeader(req.headers.cookie);
  if (!teacher) return res.status(401).json({ error: 'Bitte zuerst anmelden.' });
  req.teacher = teacher;
  next();
}

export function requireTeacher(req, res, next) {
  requireLogin(req, res, () => {
    if (req.teacher.mustChangePassword) return res.status(403).json({ error: 'Bitte zuerst ein eigenes Passwort festlegen.' });
    next();
  });
}

export function requireAdmin(req, res, next) {
  requireTeacher(req, res, () => {
    if (req.teacher.role !== 'admin') return res.status(403).json({ error: 'Dafür brauchst du Administrationsrechte.' });
    next();
  });
}

export const cleanEmail = (v) => (typeof v === 'string' ? v.trim().toLowerCase() : '');
export const cleanName = (v) => cleanText(v, 80).trim();
export const emailOk = (e) => e.length <= 190 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

/** Selbstregistrierung erlaubt? Das allererste Konto darf immer angelegt werden. */
export const registrationOpen = () => getSetting('registration', 'open') === 'open' || !db.prepare('SELECT 1 FROM teachers').get();

/** Notfall-Zugang: das Konto aus ADMIN_EMAIL bekommt beim Anmelden (wieder) Administrationsrechte. */
const isConfigAdmin = (email) => Boolean(process.env.ADMIN_EMAIL) && cleanEmail(process.env.ADMIN_EMAIL) === email;

export function registerAuthRoutes(app) {
  app.get('/api/auth/me', (req, res) => {
    const t = teacherFromCookieHeader(req.headers.cookie);
    res.json({ teacher: t, registrationNeedsCode: Boolean(process.env.REGISTRATION_CODE), registrationOpen: registrationOpen() });
  });

  app.post('/api/auth/register', (req, res) => {
    if (!registrationOpen())
      return res.status(403).json({ error: 'Die Registrierung ist geschlossen. Bitte die Administration, ein Konto für dich anzulegen.' });
    const email = cleanEmail(req.body?.email);
    const name = cleanName(req.body?.name);
    const password = String(req.body?.password || '');
    if (process.env.REGISTRATION_CODE && req.body?.registrationCode !== process.env.REGISTRATION_CODE)
      return res.status(403).json({ error: 'Der Registrierungscode ist falsch. Frag die Administration deiner Schule.' });
    if (!emailOk(email)) return res.status(400).json({ error: 'Bitte eine gültige E-Mail-Adresse eingeben.' });
    if (!name) return res.status(400).json({ error: 'Bitte einen Namen eingeben.' });
    if (password.length < 8) return res.status(400).json({ error: 'Das Passwort muss mindestens 8 Zeichen haben.' });
    if (db.prepare('SELECT 1 FROM teachers WHERE email = ?').get(email))
      return res.status(409).json({ error: 'Für diese E-Mail-Adresse gibt es schon ein Konto.' });
    const id = newId();
    // Das erste Konto einer neuen Installation verwaltet die anderen.
    const role = isConfigAdmin(email) || !db.prepare('SELECT 1 FROM teachers').get() ? 'admin' : 'teacher';
    db.prepare('INSERT INTO teachers (id, email, name, pw_hash, created_at, role) VALUES (?, ?, ?, ?, ?, ?)').run(
      id, email, name, hashPassword(password), Date.now(), role
    );
    startSession(res, id);
    res.json({ teacher: { id, email, name, role, mustChangePassword: false } });
  });

  app.post('/api/auth/login', (req, res) => {
    const email = cleanEmail(req.body?.email);
    const password = String(req.body?.password || '');
    if (!loginLimiter.allow(email))
      return res.status(429).json({ error: 'Zu viele Versuche. Bitte in 15 Minuten erneut probieren.' });
    const row = db.prepare('SELECT * FROM teachers WHERE email = ?').get(email);
    if (!row || !verifyPassword(password, row.pw_hash))
      return res.status(401).json({ error: 'E-Mail oder Passwort ist falsch.' });
    if (isConfigAdmin(email) && (row.role !== 'admin' || !row.active)) {
      db.prepare("UPDATE teachers SET role = 'admin', active = 1 WHERE id = ?").run(row.id);
      Object.assign(row, { role: 'admin', active: 1 });
    }
    if (!row.active) return res.status(403).json({ error: 'Dieses Konto ist gesperrt. Bitte wende dich an die Administration.' });
    startSession(res, row.id);
    res.json({ teacher: teacherJson(row) });
  });

  app.put('/api/auth/account', requireLogin, (req, res) => {
    const name = cleanName(req.body?.name);
    if (!name) return res.status(400).json({ error: 'Bitte einen Namen eingeben.' });
    db.prepare('UPDATE teachers SET name = ? WHERE id = ?').run(name, req.teacher.id);
    res.json({ teacher: { ...req.teacher, name } });
  });

  app.post('/api/auth/password', requireLogin, (req, res) => {
    const oldPw = String(req.body?.currentPassword || '');
    const newPw = String(req.body?.newPassword || '');
    const { id } = req.teacher;
    if (!loginLimiter.allow(`pw:${id}`))
      return res.status(429).json({ error: 'Zu viele Versuche. Bitte in 15 Minuten erneut probieren.' });
    if (!verifyPassword(oldPw, db.prepare('SELECT pw_hash FROM teachers WHERE id = ?').get(id).pw_hash))
      return res.status(403).json({ error: 'Das bisherige Passwort ist falsch.' });
    if (newPw.length < 8) return res.status(400).json({ error: 'Das neue Passwort muss mindestens 8 Zeichen haben.' });
    if (newPw === oldPw) return res.status(400).json({ error: 'Bitte ein anderes Passwort als bisher wählen.' });
    db.prepare('UPDATE teachers SET pw_hash = ?, must_change_pw = 0 WHERE id = ?').run(hashPassword(newPw), id);
    // Alle anderen Geräte abmelden
    db.prepare('DELETE FROM auth_sessions WHERE teacher_id = ? AND token_hash <> ?').run(id, sha256(parseCookies(req.headers.cookie)[COOKIE]));
    res.json({ teacher: { ...req.teacher, mustChangePassword: false } });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = parseCookies(req.headers.cookie)[COOKIE];
    if (token) db.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').run(sha256(token));
    res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`);
    res.json({ ok: true });
  });
}
