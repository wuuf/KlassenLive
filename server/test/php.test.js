// Integrationstest der PHP-Variante: startet "php -S" mit mehreren Workern und simuliert 40 Schüler:innen.
// Voraussetzung: npm run build:php. Datenbank: SQLite (Standard) oder MariaDB über KL_TEST_MYSQL="host;db;user;pass".
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { adminFlow } from './admin-flow.js';

const PORT = 4100 + Math.floor(Math.random() * 80);
const BASE = `http://localhost:${PORT}`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-php-'));
const cfgFile = path.resolve('dist-php/www/api/config.php');
let proc;
let cookie = '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function req(p, { method = 'GET', body, auth = true } = {}) {
  const res = await fetch(BASE + p, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(auth && cookie ? { Cookie: cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const sc = res.headers.get('set-cookie');
  if (sc && auth) cookie = sc.split(';')[0];
  return { status: res.status, data: await res.json() };
}
const rt = async (event, payload, auth = false) => (await req('/api/rt', { method: 'POST', body: { event, payload }, auth })).data;
const token = (i) => `phptoken-${String(i).padStart(4, '0')}-abcdefgh`;

before(async () => {
  const my = process.env.KL_TEST_MYSQL?.split(';');
  const db = my
    ? `['driver' => 'mysql', 'host' => '${my[0]}', 'name' => '${my[1]}', 'user' => '${my[2]}', 'password' => '${my[3]}']`
    : `['driver' => 'sqlite', 'file' => '${tmp}/test.sqlite']`;
  fs.writeFileSync(cfgFile, `<?php return ['db' => ${db}, 'registration_code' => 'schule123', 'public_url' => null];\n`);
  proc = spawn('php', ['-S', `localhost:${PORT}`, 'scripts/php-dev-router.php'], { env: { ...process.env, PHP_CLI_SERVER_WORKERS: '8' }, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try { await fetch(`${BASE}/api/config`); return; } catch { await sleep(100); }
  }
  throw new Error('PHP-Server startet nicht');
});

after(() => {
  proc.kill();
  fs.rmSync(cfgFile, { force: true });
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('Frontend und Weiterleitungen', async () => {
  for (const p of ['/', '/j/123456', '/app', '/impressum', '/datenschutz']) {
    const r = await fetch(BASE + p);
    assert.equal(r.status, 200);
    assert.match(await r.text(), /<div id="root">/);
  }
  const c = await req('/api/config');
  assert.equal(c.data.transport, 'poll');
  // Betreiberangaben fürs Impressum: aus betreiber.php, sonst null
  if (fs.existsSync('dist-php/www/api/betreiber.php')) assert.ok(c.data.operator.name && c.data.operator.address.length);
  else assert.equal(c.data.operator, null);
});

test('Registrierung mit Schulcode, Login, Präsentationen', async () => {
  let r = await req('/api/auth/register', { method: 'POST', body: { email: 'l@schule.de', name: 'Frau Test', password: 'geheim123', registrationCode: 'falsch' } });
  assert.equal(r.status, 403);
  r = await req('/api/auth/register', { method: 'POST', body: { email: 'l@schule.de', name: 'Frau Test', password: 'geheim123', registrationCode: 'schule123' } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const saved = cookie;
  cookie = '';
  assert.equal((await req('/api/presentations')).status, 401);
  r = await req('/api/auth/login', { method: 'POST', body: { email: 'l@schule.de', password: 'nein' } });
  assert.equal(r.status, 401);
  r = await req('/api/auth/login', { method: 'POST', body: { email: 'l@schule.de', password: 'geheim123' } });
  assert.equal(r.status, 200);
  assert.notEqual(cookie, saved);
  for (const t of ['quiz', 'vorwissen', 'exitticket', 'stimmungsbarometer']) {
    r = await req('/api/presentations', { method: 'POST', body: { template: t, folder: 'Mathe 6b' } });
    assert.equal(r.status, 200);
  }
  r = await req(`/api/presentations/${r.data.id}/duplicate`, { method: 'POST', body: {} });
  assert.match(r.data.title, /Kopie/);
  r = await req('/api/presentations');
  assert.equal(r.data.length, 5);
  r = await req(`/api/presentations/${r.data[0].id}`, { method: 'DELETE' });
  assert.equal(r.status, 200);
});

test('Live-Sitzung mit 40 Teilnehmenden über Polling', async () => {
  let r = await req('/api/presentations', { method: 'POST', body: { title: 'Live-Test' } });
  const id = r.data.id;
  const slides = [
    { id: 'slide-text-1', type: 'text', title: 'Hallo' },
    { id: 'slide-wc-001', type: 'wordcloud', question: 'Begriffe?', maxEntries: 2, maxLength: 20 },
    { id: 'slide-poll-1', type: 'poll', question: 'Quiz', options: [{ text: 'A' }, { text: 'B' }, { text: 'C' }], correct: [1] },
    { id: 'slide-rank-1', type: 'ranking', question: 'Ranking', items: ['X', 'Y', 'Z'] },
    { id: 'slide-scale1', type: 'scale', question: 'Skala', statements: ['S1', 'S2'], min: 1, max: 5 },
    { id: 'slide-lb-001', type: 'leaderboard', title: 'Beste' },
  ];
  r = await req(`/api/presentations/${id}`, { method: 'PUT', body: { data: { theme: 'dunkel', settings: { allowNicknames: true, profanityFilter: true, blocklist: ['Kevin'] }, slides } } });
  assert.equal(r.status, 200);
  r = await req(`/api/presentations/${id}/live`, { method: 'POST', body: {} });
  const { code, sessionId } = r.data;
  assert.match(code, /^\d{6}$/);
  r = await req(`/api/presentations/${id}/live`, { method: 'POST', body: {} });
  assert.equal(r.data.code, code, 'laufende Sitzung wird wieder aufgenommen');

  const P = (ev, pl = {}) => rt(ev, { code, ...pl }, true);
  const pj = await P('presenter:join');
  assert.equal(pj.ok, true, JSON.stringify(pj));
  assert.equal(pj.slides.length, 6);
  assert.ok((await rt('presenter:join', { code })).error, 'ohne Login keine Steuerung');
  const pstate = async () => (await P('presenter:poll', { v: 0 })).state;

  for (let i = 0; i < 40; i++) {
    const j = await rt('participant:join', { code, token: token(i), nick: i === 0 ? 'Arschloch' : i === 1 ? 'Lisa' : undefined });
    assert.equal(j.ok, true, j.error);
  }
  assert.equal((await pstate()).participantCount, 40);
  const S = (i, slideId, value) => rt('participant:submit', { code, token: token(i), slideId, value });

  assert.ok((await S(0, 'slide-wc-001', ['Test'])).error, 'inaktive Folie');
  await P('presenter:goto', { index: 1 });
  // Schüler bemerkt den Folienwechsel per Polling
  const ps = await rt('participant:poll', { code, token: token(2), pv: pj.state.version - 99 });
  assert.equal(ps.state.slides[0].id, 'slide-wc-001');
  const unchanged = await rt('participant:poll', { code, token: token(2), pv: ps.state.pversion });
  assert.equal(unchanged.unchanged, true);

  const t0 = Date.now();
  assert.equal((await S(0, 'slide-wc-001', ['Energie'])).ok, true);
  assert.ok((await pstate()).results['slide-wc-001'].words.energie);
  const lat = Date.now() - t0;
  assert.ok(lat < 300, `Serverweg ${lat} ms`);

  const words = ['Energie', 'energie', 'ENERGIE', 'Strom', 'Wind', 'Sonne', 'Scheiße', 'kevin'];
  const res = await Promise.all(Array.from({ length: 39 }, (_, k) => S(k + 1, 'slide-wc-001', [words[k % words.length]])));
  assert.equal(res.filter((x) => x.ok).length, 30, JSON.stringify(res.filter((x) => !x.ok).map((x) => x.error)));
  assert.ok((await S(3, 'slide-wc-001', ['Fuuuck'])).error);
  await S(1, 'slide-wc-001', ['Wasser']);
  assert.ok((await S(1, 'slide-wc-001', ['Noch eins'])).error, 'max. 2 Begriffe');
  let wc = (await pstate()).results['slide-wc-001'];
  assert.equal(wc.words.energie.count, 1 + 5 * 3, 'gleichzeitige Eingaben gehen nicht verloren, Schreibweisen zusammengefasst');
  assert.equal(wc.words['scheiße'], undefined);
  assert.equal(wc.words.kevin, undefined);

  await P('presenter:removeWord', { slideId: 'slide-wc-001', key: 'wind' });
  wc = (await pstate()).results['slide-wc-001'];
  assert.equal(wc.words.wind, undefined);
  assert.ok(wc.blocked.includes('wind'));
  assert.ok((await S(5, 'slide-wc-001', ['Wind'])).error);

  const spam = await Promise.all(Array.from({ length: 20 }, () => S(39, 'slide-wc-001', ['x'])));
  assert.ok(spam.some((x) => x.error?.startsWith('Langsam')));

  await P('presenter:goto', { index: 2 });
  await P('presenter:slideState', { slideId: 'slide-poll-1', patch: { hidden: true } });
  const pp = await rt('participant:poll', { code, token: token(2), pv: 0 });
  assert.equal(pp.state.slides[0].correct, undefined, 'Lösung nicht verraten');
  await Promise.all(Array.from({ length: 30 }, (_, i) => S(i, 'slide-poll-1', i % 3 === 0 ? 0 : 1)));
  assert.ok((await S(0, 'slide-poll-1', 1)).error, 'nur eine Stimme');
  await P('presenter:slideState', { slideId: 'slide-poll-1', patch: { locked: true } });
  assert.ok((await S(35, 'slide-poll-1', 1)).error, 'gesperrt');
  let st = await pstate();
  assert.deepEqual(st.results['slide-poll-1'].counts, [10, 20, 0]);
  assert.equal(st.state['slide-poll-1'].hidden, true);
  await P('presenter:slideState', { slideId: 'slide-poll-1', patch: { revealed: true } });
  const rev = await rt('participant:poll', { code, token: token(2), pv: 0 });
  assert.deepEqual(rev.state.slides[0].correct, [1]);

  await P('presenter:goto', { index: 3 });
  await Promise.all(Array.from({ length: 38 }, (_, i) => S(i, 'slide-rank-1', i < 25 ? [2, 0, 1] : [0, 1, 2])));
  assert.ok((await S(0, 'slide-rank-1', [0, 0, 1])).error);
  st = await pstate();
  assert.deepEqual(st.results['slide-rank-1'].points, [25 * 2 + 13 * 3, 25 + 13 * 2, 25 * 3 + 13]);

  await P('presenter:goto', { index: 4 });
  await P('presenter:timer', { slideId: 'slide-scale1', seconds: 2 });
  await Promise.all(Array.from({ length: 20 }, (_, i) => S(i, 'slide-scale1', [1 + (i % 5), 5])));
  await sleep(2200);
  assert.ok((await S(30, 'slide-scale1', [3, 3])).error, 'Timer schließt Abstimmung');
  st = await pstate();
  assert.equal(st.state['slide-scale1'].locked, true);
  assert.equal(st.results['slide-scale1'].statements[0].n, 20);
  assert.equal(st.results['slide-scale1'].statements[1].sum, 100);

  await P('presenter:goto', { index: 5 });
  st = await pstate();
  assert.equal(st.leaderboard.length, 10);
  assert.ok(!st.leaderboard.some((p) => /arsch/i.test(p.nick)));
  assert.equal((await rt('participant:poll', { code, token: token(1), pv: 0 })).state.nick, 'Lisa');
  assert.equal((await rt('participant:poll', { code, token: token(0), pv: 0 })).state.slides[0].myScore, 0);

  await P('presenter:pace', { pace: 'self' });
  const self = await rt('participant:poll', { code, token: token(39), pv: 0 });
  assert.equal(self.state.slides.length, 4);

  await P('presenter:reset', { slideId: 'slide-poll-1' });
  st = await pstate();
  assert.deepEqual(st.results['slide-poll-1'].counts, [0, 0, 0]);

  await P('presenter:end');
  assert.equal((await rt('participant:poll', { code, token: token(1), pv: 0 })).ended, true);
  r = await req(`/api/sessions/${sessionId}`);
  assert.equal(r.status, 200);
  assert.ok(r.data.endedAt);
  assert.equal(r.data.participants, 40);
  const json = JSON.stringify(r.data);
  assert.ok(!json.includes('phptoken') && !json.includes('Lisa'), 'keine Tokens oder Spitznamen gespeichert');
  r = await req(`/api/sessions/${sessionId}`, { method: 'DELETE' });
  assert.equal(r.status, 200);
});

test('Nutzerverwaltung', () => adminFlow(BASE, { email: 'l@schule.de', password: 'geheim123', registrationCode: 'schule123' }));
