// PPsystem – Server: REST-API für Lehrkräfte + Socket.io für den Live-Betrieb.
// Datenschutz: kein Request-Logging, keine IP-Speicherung, keine Tracking- oder Drittanbieter-Ressourcen.
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import { Server } from 'socket.io';
import { db } from './db.js';
import { registerAuthRoutes, requireTeacher } from './auth.js';
import { registerAdminRoutes } from './admin.js';
import { sanitizeData, templateData, TEMPLATES } from './slides.js';
import { attachRealtime, startOrGetSession, activeSessionForPresentation } from './live.js';
import { newId, cleanText } from './util.js';

const PORT = Number(process.env.PORT || 3000);
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', false);
app.use(express.json({ limit: '25mb' }));

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'self' ws: wss:; script-src 'self'; frame-ancestors 'self'"
  );
  next();
});

// Schutz gegen Cross-Site-Anfragen auf die API: nur JSON-Anfragen erlaubt.
app.use('/api', (req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'DELETE' && !req.is('application/json'))
    return res.status(415).json({ error: 'Nur JSON-Anfragen erlaubt.' });
  next();
});

registerAuthRoutes(app);
registerAdminRoutes(app);

/** Betreiberangaben für Impressum und Datenschutzerklärung (aus .env). */
function operatorInfo(env = process.env) {
  if (!env.OPERATOR_NAME) return null;
  return {
    name: env.OPERATOR_NAME,
    address: (env.OPERATOR_ADDRESS || '').split('|').map((s) => s.trim()).filter(Boolean),
    email: env.OPERATOR_EMAIL || '',
    note: env.OPERATOR_NOTE || '',
    hosting: env.OPERATOR_HOSTING || '',
    mailProvider: env.OPERATOR_MAIL_PROVIDER || '',
    logDays: Number(env.OPERATOR_LOG_DAYS) || null,
    authority: env.OPERATOR_AUTHORITY || '',
  };
}

app.get('/api/config', (req, res) => {
  const lanUrls = Object.values(os.networkInterfaces()).flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => `http://${i.address}:${PORT}`);
  res.json({ publicUrl: process.env.PUBLIC_URL || null, lanUrls, operator: operatorInfo(), templates: Object.entries(TEMPLATES).map(([key, t]) => ({ key, title: t.title })) });
});

// ---------- Präsentationen ----------

const ownPresentation = (req, res) => {
  const row = db.prepare('SELECT * FROM presentations WHERE id = ? AND teacher_id = ?').get(req.params.id, req.teacher.id);
  if (!row) res.status(404).json({ error: 'Präsentation nicht gefunden.' });
  return row;
};

const toJson = (row) => ({
  id: row.id, title: row.title, folder: row.folder, data: JSON.parse(row.data),
  createdAt: row.created_at, updatedAt: row.updated_at,
  liveCode: activeSessionForPresentation(row.id)?.code || null,
});

app.get('/api/presentations', requireTeacher, (req, res) => {
  const rows = db
    .prepare('SELECT id, title, folder, data, updated_at FROM presentations WHERE teacher_id = ? ORDER BY updated_at DESC')
    .all(req.teacher.id);
  res.json(
    rows.map((r) => {
      const d = JSON.parse(r.data);
      return {
        id: r.id, title: r.title, folder: r.folder, updatedAt: r.updated_at, theme: d.theme,
        slideCount: d.slides.length, firstSlide: d.slides[0] ? { ...d.slides[0], image: '' } : null,
        liveCode: activeSessionForPresentation(r.id)?.code || null,
      };
    })
  );
});

app.post('/api/presentations', requireTeacher, (req, res) => {
  const t = templateData(req.body?.template);
  const id = newId();
  const now = Date.now();
  const title = cleanText(req.body?.title, 200).trim() || t.title;
  db.prepare('INSERT INTO presentations (id, teacher_id, title, folder, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    id, req.teacher.id, title, cleanText(req.body?.folder, 80).trim(), JSON.stringify(t.data), now, now
  );
  res.json(toJson(db.prepare('SELECT * FROM presentations WHERE id = ?').get(id)));
});

app.get('/api/presentations/:id', requireTeacher, (req, res) => {
  const row = ownPresentation(req, res);
  if (row) res.json(toJson(row));
});

app.put('/api/presentations/:id', requireTeacher, (req, res) => {
  const row = ownPresentation(req, res);
  if (!row) return;
  const title = req.body?.title !== undefined ? cleanText(req.body.title, 200).trim() || 'Ohne Titel' : row.title;
  const folder = req.body?.folder !== undefined ? cleanText(req.body.folder, 80).trim() : row.folder;
  const data = req.body?.data !== undefined ? JSON.stringify(sanitizeData(req.body.data)) : row.data;
  db.prepare('UPDATE presentations SET title = ?, folder = ?, data = ?, updated_at = ? WHERE id = ?').run(title, folder, data, Date.now(), row.id);
  res.json(toJson(db.prepare('SELECT * FROM presentations WHERE id = ?').get(row.id)));
});

app.post('/api/presentations/:id/duplicate', requireTeacher, (req, res) => {
  const row = ownPresentation(req, res);
  if (!row) return;
  const data = JSON.parse(row.data);
  data.slides = data.slides.map((s) => ({ ...s, id: newId() }));
  const id = newId();
  const now = Date.now();
  db.prepare('INSERT INTO presentations (id, teacher_id, title, folder, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    id, req.teacher.id, `${row.title} (Kopie)`, row.folder, JSON.stringify(data), now, now
  );
  res.json(toJson(db.prepare('SELECT * FROM presentations WHERE id = ?').get(id)));
});

app.delete('/api/presentations/:id', requireTeacher, (req, res) => {
  const row = ownPresentation(req, res);
  if (!row) return;
  db.prepare('DELETE FROM presentations WHERE id = ?').run(row.id);
  res.json({ ok: true });
});

// Live-Sitzung starten (oder laufende wieder aufnehmen)
app.post('/api/presentations/:id/live', requireTeacher, (req, res) => {
  const row = ownPresentation(req, res);
  if (!row) return;
  const s = startOrGetSession({
    teacherId: req.teacher.id, presentationId: row.id, title: row.title,
    data: JSON.parse(row.data), restart: Boolean(req.body?.restart),
  });
  res.json({ code: s.code, sessionId: s.id });
});

// ---------- Ergebnisse vergangener Sitzungen ----------

app.get('/api/sessions', requireTeacher, (req, res) => {
  const rows = db
    .prepare('SELECT id, code, presentation_id, title, participants, started_at, ended_at FROM live_sessions WHERE teacher_id = ? ORDER BY started_at DESC LIMIT 200')
    .all(req.teacher.id);
  res.json(rows.map((r) => ({ id: r.id, code: r.code, presentationId: r.presentation_id, title: r.title, participants: r.participants, startedAt: r.started_at, endedAt: r.ended_at })));
});

app.get('/api/sessions/:id', requireTeacher, (req, res) => {
  const r = db.prepare('SELECT * FROM live_sessions WHERE id = ? AND teacher_id = ?').get(req.params.id, req.teacher.id);
  if (!r) return res.status(404).json({ error: 'Ergebnis nicht gefunden.' });
  const snap = JSON.parse(r.snapshot);
  res.json({
    id: r.id, title: r.title, code: r.code, participants: r.participants, startedAt: r.started_at, endedAt: r.ended_at,
    theme: snap.theme, fontScale: snap.fontScale, slides: snap.slides, results: JSON.parse(r.results),
  });
});

app.delete('/api/sessions/:id', requireTeacher, (req, res) => {
  const r = db.prepare('SELECT id, ended_at FROM live_sessions WHERE id = ? AND teacher_id = ?').get(req.params.id, req.teacher.id);
  if (!r) return res.status(404).json({ error: 'Ergebnis nicht gefunden.' });
  if (!r.ended_at) return res.status(409).json({ error: 'Die Sitzung läuft noch. Bitte zuerst beenden.' });
  db.prepare('DELETE FROM live_sessions WHERE id = ?').run(r.id);
  res.json({ ok: true });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Nicht gefunden.' }));

// ---------- Frontend ausliefern ----------
const dist = path.resolve('client/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { index: false, maxAge: '1h' }));
  app.get(/^(?!\/socket\.io).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.use((err, req, res, _next) => {
  console.error(err.message);
  res.status(err.status || 500).json({ error: err.status === 413 ? 'Die Datei ist zu groß.' : 'Serverfehler.' });
});

const server = http.createServer(app);
const io = new Server(server, {
  serveClient: false,
  maxHttpBufferSize: 1e6,
  pingInterval: 20000,
  pingTimeout: 20000,
  cors: process.env.DEV_ORIGIN ? { origin: process.env.DEV_ORIGIN, credentials: true } : undefined,
});
attachRealtime(io);

server.listen(PORT, () => {
  console.log(`PPsystem läuft auf http://localhost:${PORT}`);
  const lan = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal);
  for (const i of lan) console.log(`  im Schulnetz:  http://${i.address}:${PORT}`);
  if (!process.env.PUBLIC_URL) console.log('  Tipp: PUBLIC_URL setzen, damit der QR-Code die richtige Adresse enthält.');
});
