// Integrationstest: startet den Server, legt eine Lehrkraft an und simuliert 40 Schüler:innen.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { adminFlow } from './admin-flow.js';
import { io } from 'socket.io-client';

const PORT = 3900 + Math.floor(Math.random() * 90);
const BASE = `http://localhost:${PORT}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-test-'));
let proc;
let cookie = '';

const req = async (p, { method = 'GET', body } = {}) => {
  const res = await fetch(BASE + p, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const sc = res.headers.get('set-cookie');
  if (sc) cookie = sc.split(';')[0];
  return { status: res.status, data: await res.json() };
};
const allSockets = [];
const ack = (s, ev, payload) => new Promise((r) => s.emit(ev, payload, r));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const token = (i) => `testtoken-${String(i).padStart(4, '0')}-abcdefgh`;

before(async () => {
  proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], {
    env: { ...process.env, PORT: String(PORT), DATA_DIR: dataDir, OPERATOR_NAME: 'Test Betreiber', OPERATOR_ADDRESS: 'Weg 1|12345 Ort' },
    stdio: 'pipe',
  });
  for (let i = 0; i < 50; i++) {
    try { await fetch(`${BASE}/api/config`); return; } catch { await sleep(100); }
  }
  throw new Error('Server startet nicht');
});

after(() => {
  for (const s of allSockets) s.close();
  proc.kill();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('Betreiberangaben für das Impressum', async () => {
  const { operator } = (await req('/api/config')).data;
  assert.equal(operator.name, 'Test Betreiber');
  assert.deepEqual(operator.address, ['Weg 1', '12345 Ort']);
});

test('Registrierung, Login-Schutz und Präsentation', async () => {
  let r = await req('/api/auth/register', { method: 'POST', body: { email: 'lehrer@schule.de', name: 'Herr Test', password: 'geheim123' } });
  assert.equal(r.status, 200);
  r = await req('/api/auth/register', { method: 'POST', body: { email: 'lehrer@schule.de', name: 'X', password: 'geheim123' } });
  assert.equal(r.status, 409);
  const saved = cookie;
  cookie = '';
  r = await req('/api/presentations');
  assert.equal(r.status, 401);
  r = await req('/api/auth/login', { method: 'POST', body: { email: 'lehrer@schule.de', password: 'falsch' } });
  assert.equal(r.status, 401);
  cookie = saved;
  r = await req('/api/presentations', { method: 'POST', body: { template: 'quiz', folder: 'Mathe 6b' } });
  assert.equal(r.status, 200);
  assert.equal(r.data.folder, 'Mathe 6b');
});

test('Live-Sitzung mit 40 Teilnehmenden', async () => {
  // Präsentation mit allen interaktiven Typen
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

  // Präsentator:in
  const presenter = io(BASE, { transports: ['websocket'], extraHeaders: { Cookie: cookie } });
  allSockets.push(presenter);
  const states = [];
  presenter.on('pstate', (s) => states.push(s));
  const pj = await ack(presenter, 'presenter:join', { code });
  assert.equal(pj.ok, true);
  assert.equal(pj.slides.length, 6);

  // Fremde Person ohne Login kann nicht steuern
  const intruder = io(BASE, { transports: ['websocket'] });
  const ij = await ack(intruder, 'presenter:join', { code });
  assert.ok(ij.error);
  intruder.close();

  // 40 Schüler:innen
  const students = [];
  for (let i = 0; i < 40; i++) {
    const s = io(BASE, { transports: ['websocket'] });
    allSockets.push(s);
    const j = await ack(s, 'participant:join', { code, token: token(i), nick: i === 0 ? 'Arschloch' : i === 1 ? 'Lisa' : undefined });
    assert.equal(j.ok, true, j.error);
    students.push(s);
  }
  await sleep(200);
  assert.equal(states.at(-1).participantCount, 40);

  // Antwort auf inaktive Folie wird abgelehnt
  let a = await ack(students[0], 'participant:submit', { slideId: 'slide-wc-001', value: ['Test'] });
  assert.ok(a.error);

  // Wortwolke
  await ack(presenter, 'presenter:goto', { index: 1 });
  const t0 = Date.now();
  a = await ack(students[0], 'participant:submit', { slideId: 'slide-wc-001', value: ['Energie'] });
  assert.equal(a.ok, true);
  await sleep(150);
  const latency = Date.now() - t0;
  assert.ok(states.at(-1).results['slide-wc-001'].words.energie, 'Begriff kommt beim Präsentator an');
  assert.ok(latency < 500, `Latenz ${latency} ms`);

  const words = ['Energie', 'energie', 'ENERGIE', 'Strom', 'Wind', 'Sonne', 'Scheiße', 'kevin'];
  await Promise.all(students.slice(1).map((s, i) => ack(s, 'participant:submit', { slideId: 'slide-wc-001', value: [words[i % words.length]] })));
  a = await ack(students[3], 'participant:submit', { slideId: 'slide-wc-001', value: ['Fuuuck'] });
  assert.ok(a.error, 'Schimpfwort wird abgelehnt');
  // Maximal 2 Begriffe
  await ack(students[1], 'participant:submit', { slideId: 'slide-wc-001', value: ['Wasser'] });
  a = await ack(students[1], 'participant:submit', { slideId: 'slide-wc-001', value: ['Noch eins'] });
  assert.ok(a.error);
  await sleep(150);
  let wc = states.at(-1).results['slide-wc-001'];
  assert.ok(wc.words.energie.count >= 10, 'Groß-/Kleinschreibung zusammengefasst');
  assert.equal(wc.words['scheiße'], undefined);
  assert.equal(wc.words['kevin'], undefined, 'Eigene Sperrliste greift');

  // Moderation: Wort löschen + Sperre
  await ack(presenter, 'presenter:removeWord', { slideId: 'slide-wc-001', key: 'wind' });
  await sleep(150);
  wc = states.at(-1).results['slide-wc-001'];
  assert.equal(wc.words.wind, undefined);
  assert.ok(wc.blocked.includes('wind'));
  a = await ack(students[5], 'participant:submit', { slideId: 'slide-wc-001', value: ['Wind'] });
  assert.ok(a.error);

  // Ratelimit
  const spam = await Promise.all(Array.from({ length: 20 }, () => ack(students[39], 'participant:submit', { slideId: 'slide-wc-001', value: ['x'] })));
  assert.ok(spam.some((x) => x.error?.startsWith('Langsam')));

  // Quiz-Abstimmung, ausgeblendet + Sperre
  await ack(presenter, 'presenter:goto', { index: 2 });
  await ack(presenter, 'presenter:slideState', { slideId: 'slide-poll-1', patch: { hidden: true } });
  const pState = await new Promise((res) => { students[2].once('state', res); });
  assert.equal(pState.slides[0].correct, undefined, 'Lösung wird nicht verraten');
  await Promise.all(students.slice(0, 30).map((s, i) => ack(s, 'participant:submit', { slideId: 'slide-poll-1', value: i % 3 === 0 ? 0 : 1 })));
  a = await ack(students[0], 'participant:submit', { slideId: 'slide-poll-1', value: 1 });
  assert.ok(a.error, 'Nur eine Stimme');
  await ack(presenter, 'presenter:slideState', { slideId: 'slide-poll-1', patch: { locked: true } });
  a = await ack(students[35], 'participant:submit', { slideId: 'slide-poll-1', value: 1 });
  assert.ok(a.error, 'Gesperrt');
  await sleep(150);
  const poll = states.at(-1).results['slide-poll-1'];
  assert.deepEqual(poll.counts, [10, 20, 0]);
  assert.equal(poll.respondents, 30);
  assert.equal(states.at(-1).state['slide-poll-1'].hidden, true);

  // Ranking
  await ack(presenter, 'presenter:goto', { index: 3 });
  // Schüler 39 ist nach dem Spam-Test noch gedrosselt
  await Promise.all(students.slice(0, 38).map((s, i) => ack(s, 'participant:submit', { slideId: 'slide-rank-1', value: i < 25 ? [2, 0, 1] : [0, 1, 2] })));
  a = await ack(students[0], 'participant:submit', { slideId: 'slide-rank-1', value: [0, 0, 1] });
  assert.ok(a.error);
  await sleep(150);
  const rank = states.at(-1).results['slide-rank-1'];
  assert.deepEqual(rank.points, [25 * 2 + 13 * 3, 25 * 1 + 13 * 2, 25 * 3 + 13 * 1]);

  // Skala + Timer
  await ack(presenter, 'presenter:goto', { index: 4 });
  await ack(presenter, 'presenter:timer', { slideId: 'slide-scale1', seconds: 1 });
  await Promise.all(students.slice(0, 20).map((s, i) => ack(s, 'participant:submit', { slideId: 'slide-scale1', value: [1 + (i % 5), 5] })));
  await sleep(1300);
  a = await ack(students[30], 'participant:submit', { slideId: 'slide-scale1', value: [3, 3] });
  assert.ok(a.error, 'Timer schließt Abstimmung');
  await sleep(150);
  const sc = states.at(-1).results['slide-scale1'];
  assert.equal(sc.statements[0].n, 20);
  assert.equal(sc.statements[1].sum, 100);

  // Bestenliste mit Spitznamen (Schimpfwort-Spitzname wurde ignoriert)
  await ack(presenter, 'presenter:goto', { index: 5 });
  const lb = states.at(-1).leaderboard;
  assert.equal(lb.length, 10);
  assert.ok(!lb.some((p) => /arsch/i.test(p.nick)));
  assert.ok(lb.some((p) => p.nick === 'Lisa'));

  // Selbstgesteuertes Tempo
  await ack(presenter, 'presenter:pace', { pace: 'self' });
  const selfState = await new Promise((res) => { students[39].once('state', res); });
  assert.equal(selfState.slides.length, 4);

  // Beenden → Ergebnisse gespeichert, keine Tokens
  const endedP = new Promise((res) => students[0].once('ended', res));
  await ack(presenter, 'presenter:end', {});
  await endedP;
  r = await req(`/api/sessions/${sessionId}`);
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.results['slide-poll-1'].counts, [10, 20, 0]);
  assert.ok(r.data.endedAt);
  assert.ok(!JSON.stringify(r.data).includes('testtoken'), 'Keine Teilnehmer-Tokens gespeichert');
  assert.ok(!JSON.stringify(r.data).includes('Lisa'), 'Keine Spitznamen gespeichert');

  // Datenbank enthält keine Tokens/IPs
  const dbBytes = fs.readFileSync(path.join(dataDir, 'ppsystem.sqlite'));
  assert.ok(!dbBytes.includes('testtoken'));

  r = await req(`/api/sessions/${sessionId}`, { method: 'DELETE' });
  assert.equal(r.status, 200);

  for (const s of students) s.close();
  presenter.close();
});

test('Nutzerverwaltung', () => adminFlow(BASE, { email: 'lehrer@schule.de', password: 'geheim123' }));
