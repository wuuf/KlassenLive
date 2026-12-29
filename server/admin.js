// Nutzerverwaltung: Lehrkräfte-Konten anlegen, bearbeiten, sperren, löschen (nur Administration).
// Datensparsamkeit: Die Administration sieht nur Kontodaten und Anzahlen, keine Inhalte und keine Anmeldezeiten.
import crypto from 'node:crypto';
import { db, setSetting } from './db.js';
import { cleanEmail, cleanName, emailOk, hashPassword, loginLimiter, registrationOpen, requireAdmin } from './auth.js';
import { endSessionsOfTeacher } from './live.js';
import { newId } from './util.js';

/** Vorläufiges Passwort ohne verwechselbare Zeichen (l/1, o/0). Muss bei der ersten Anmeldung geändert werden. */
function tempPassword() {
  const chars = 'abcdefghijkmnpqrstuvwxyz23456789';
  const s = Array.from({ length: 12 }, () => chars[crypto.randomInt(chars.length)]).join('');
  return s.match(/.{4}/g).join('-');
}

const SELECT = `SELECT t.id, t.name, t.email, t.role, t.active, t.must_change_pw, t.created_at,
    (SELECT COUNT(*) FROM presentations p WHERE p.teacher_id = t.id) AS presentations,
    (SELECT COUNT(*) FROM live_sessions l WHERE l.teacher_id = t.id) AS results
  FROM teachers t`;
const userJson = (r) => ({
  id: r.id, name: r.name, email: r.email, role: r.role, active: Boolean(r.active), mustChangePassword: Boolean(r.must_change_pw),
  createdAt: r.created_at, presentations: r.presentations, results: r.results,
});
const getUser = (id) => {
  const r = db.prepare(`${SELECT} WHERE t.id = ?`).get(id);
  return r ? userJson(r) : null;
};

function transaction(fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    fn();
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

/** Prüft die Kontodaten und liefert eine Fehlermeldung [Status, Text] oder null. */
function checkUser({ name, email, role }, ownId = '') {
  if (!name) return [400, 'Bitte einen Namen eingeben.'];
  if (!emailOk(email)) return [400, 'Bitte eine gültige E-Mail-Adresse eingeben.'];
  if (role !== 'teacher' && role !== 'admin') return [400, 'Unbekannte Rolle.'];
  if (db.prepare('SELECT 1 FROM teachers WHERE email = ? AND id <> ?').get(email, ownId))
    return [409, 'Für diese E-Mail-Adresse gibt es schon ein Konto.'];
  return null;
}

export function registerAdminRoutes(app) {
  app.use('/api/admin', requireAdmin);

  app.param('userId', (req, res, next, id) => {
    req.user = getUser(id);
    if (!req.user) return res.status(404).json({ error: 'Konto nicht gefunden.' });
    req.isSelf = req.user.id === req.teacher.id;
    next();
  });

  app.put('/api/admin/settings', (req, res) => {
    setSetting('registration', req.body?.registrationOpen ? 'open' : 'closed');
    res.json({ registrationOpen: registrationOpen() });
  });

  app.get('/api/admin/users', (req, res) => {
    res.json({
      users: db.prepare(`${SELECT} ORDER BY t.name, t.email`).all().map(userJson),
      registrationOpen: registrationOpen(),
      registrationNeedsCode: Boolean(process.env.REGISTRATION_CODE),
    });
  });

  app.post('/api/admin/users', (req, res) => {
    const u = { name: cleanName(req.body?.name), email: cleanEmail(req.body?.email), role: req.body?.role ?? 'teacher' };
    const err = checkUser(u);
    if (err) return res.status(err[0]).json({ error: err[1] });
    const id = newId();
    const password = tempPassword();
    db.prepare('INSERT INTO teachers (id, email, name, pw_hash, created_at, role, must_change_pw) VALUES (?, ?, ?, ?, ?, ?, 1)').run(
      id, u.email, u.name, hashPassword(password), Date.now(), u.role
    );
    res.json({ user: getUser(id), password });
  });

  app.post('/api/admin/users/:userId/password', (req, res) => {
    if (req.isSelf) return res.status(409).json({ error: 'Dein eigenes Passwort änderst du unter „Mein Konto“.' });
    const { id, email } = req.user;
    const password = tempPassword();
    db.prepare('UPDATE teachers SET pw_hash = ?, must_change_pw = 1 WHERE id = ?').run(hashPassword(password), id);
    db.prepare('DELETE FROM auth_sessions WHERE teacher_id = ?').run(id);
    loginLimiter.reset(email);
    res.json({ user: getUser(id), password });
  });

  app.put('/api/admin/users/:userId', (req, res) => {
    const b = req.body || {};
    const { id } = req.user;
    const u = {
      name: b.name !== undefined ? cleanName(b.name) : req.user.name,
      email: b.email !== undefined ? cleanEmail(b.email) : req.user.email,
      role: b.role !== undefined ? b.role : req.user.role,
    };
    const active = b.active !== undefined ? Boolean(b.active) : req.user.active;
    // Damit bleibt immer mindestens eine Administration übrig.
    if (req.isSelf && (u.role !== 'admin' || !active))
      return res.status(409).json({ error: 'Du kannst dir nicht selbst die Administrationsrechte entziehen oder dich sperren.' });
    const err = checkUser(u, id);
    if (err) return res.status(err[0]).json({ error: err[1] });
    db.prepare('UPDATE teachers SET name = ?, email = ?, role = ?, active = ? WHERE id = ?').run(u.name, u.email, u.role, active ? 1 : 0, id);
    if (!active) {
      db.prepare('DELETE FROM auth_sessions WHERE teacher_id = ?').run(id);
      endSessionsOfTeacher(id);
    }
    res.json({ user: getUser(id) });
  });

  app.delete('/api/admin/users/:userId', (req, res) => {
    if (req.isSelf) return res.status(409).json({ error: 'Du kannst dein eigenes Konto nicht löschen.' });
    const { id, name, email } = req.user;
    endSessionsOfTeacher(id);
    transaction(() => {
      if (req.query.transfer === '1') {
        for (const p of db.prepare('SELECT id, folder FROM presentations WHERE teacher_id = ?').all(id))
          db.prepare('UPDATE presentations SET teacher_id = ?, folder = ? WHERE id = ?').run(
            req.teacher.id, (p.folder ? `${name} – ${p.folder}` : name).slice(0, 80), p.id
          );
        db.prepare('UPDATE live_sessions SET teacher_id = ? WHERE teacher_id = ?').run(req.teacher.id, id);
      }
      // Übrige Präsentationen, Ergebnisse und Anmeldungen löscht die Datenbank mit (ON DELETE CASCADE).
      db.prepare('DELETE FROM teachers WHERE id = ?').run(id);
    });
    loginLimiter.reset(email);
    res.json({ ok: true });
  });
}
