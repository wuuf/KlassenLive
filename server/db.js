// Persistente Daten: Lehrkräfte, Präsentationen und (anonyme) Ergebnisse.
// SQLite (node:sqlite) – keine zusätzliche Datenbank-Installation nötig.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const dataDir = path.resolve(process.env.DATA_DIR || 'data');
fs.mkdirSync(dataDir, { recursive: true });

export const db = new DatabaseSync(process.env.DB_FILE || path.join(dataDir, 'ppsystem.sqlite'));

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS teachers (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    pw_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS auth_sessions (
    token_hash TEXT PRIMARY KEY,
    teacher_id TEXT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS presentations (
    id TEXT PRIMARY KEY,
    teacher_id TEXT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    folder TEXT NOT NULL DEFAULT '',
    data TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

  -- Ergebnisse einer Live-Sitzung: nur aggregierte Werte, keine Teilnehmerdaten.
  CREATE TABLE IF NOT EXISTS live_sessions (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL,
    presentation_id TEXT REFERENCES presentations(id) ON DELETE SET NULL,
    teacher_id TEXT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    snapshot TEXT NOT NULL,
    results TEXT NOT NULL,
    participants INTEGER NOT NULL DEFAULT 0,
    started_at INTEGER NOT NULL,
    ended_at INTEGER
  );

  CREATE INDEX IF NOT EXISTS idx_pres_teacher ON presentations(teacher_id);
  CREATE INDEX IF NOT EXISTS idx_live_teacher ON live_sessions(teacher_id);
`);

// Nutzerverwaltung: Spalten in bestehenden Datenbanken ergänzen, vorhandene Konten bleiben erhalten.
const columns = new Set(db.prepare('PRAGMA table_info(teachers)').all().map((c) => c.name));
if (!columns.has('role')) db.exec("ALTER TABLE teachers ADD COLUMN role TEXT NOT NULL DEFAULT 'teacher'");
if (!columns.has('active')) db.exec('ALTER TABLE teachers ADD COLUMN active INTEGER NOT NULL DEFAULT 1');
if (!columns.has('must_change_pw')) db.exec('ALTER TABLE teachers ADD COLUMN must_change_pw INTEGER NOT NULL DEFAULT 0');
db.exec('CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT NOT NULL)');
// Gibt es noch keine Administration, übernimmt das älteste Konto.
if (!db.prepare("SELECT 1 FROM teachers WHERE role = 'admin'").get())
  db.exec("UPDATE teachers SET role = 'admin' WHERE id = (SELECT id FROM teachers ORDER BY created_at, id LIMIT 1)");

export const getSetting = (k, fallback) => db.prepare('SELECT v FROM settings WHERE k = ?').get(k)?.v ?? fallback;
export const setSetting = (k, v) =>
  db.prepare('INSERT INTO settings (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').run(k, v);

// Live-Sitzungen leben im Arbeitsspeicher. Nach einem Neustart gelten offene Sitzungen als beendet.
db.prepare('UPDATE live_sessions SET ended_at = ? WHERE ended_at IS NULL').run(Date.now());
db.prepare('DELETE FROM auth_sessions WHERE expires_at < ?').run(Date.now());
