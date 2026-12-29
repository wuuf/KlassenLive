// Gemeinsamer Test der Nutzerverwaltung für die Node- und die PHP-Variante.
// Voraussetzung: Das Konto "admin" wurde als erstes angelegt.
import assert from 'node:assert/strict';

function client(base) {
  let cookie = '';
  return async (method, path, body) => {
    const res = await fetch(`${base}/api${path}`, {
      method,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const sc = res.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    return { status: res.status, data: await res.json() };
  };
}

export async function adminFlow(base, { email, password, registrationCode }) {
  const admin = client(base);
  let r = await admin('POST', '/auth/login', { email, password });
  assert.equal(r.data.teacher.role, 'admin', 'erstes Konto ist Administration');
  const adminId = r.data.teacher.id;

  // Nur die Administration hat Zugriff
  const guest = client(base);
  assert.equal((await guest('GET', '/admin/users')).status, 401);
  r = await guest('POST', '/auth/register', { email: 'zwei@schule.de', name: 'Zwei', password: 'geheim123', registrationCode, role: 'admin' });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.teacher.role, 'teacher', 'Rolle lässt sich nicht selbst setzen');
  const zweiId = r.data.teacher.id;
  for (const [m, p, b] of [
    ['GET', '/admin/users'], ['POST', '/admin/users', { name: 'X', email: 'x@schule.de' }], ['PUT', '/admin/settings', { registrationOpen: true }],
    ['PUT', `/admin/users/${zweiId}`, { role: 'admin' }], ['POST', `/admin/users/${adminId}/password`, {}], ['DELETE', `/admin/users/${adminId}`],
  ]) assert.equal((await guest(m, p, b)).status, 403, `${m} ${p}`);

  // Konto anlegen, vorläufiges Passwort muss geändert werden
  assert.equal((await admin('POST', '/admin/users', { name: 'A', email: 'keine-mail' })).status, 400);
  assert.equal((await admin('POST', '/admin/users', { name: ' ', email: 'a@schule.de' })).status, 400);
  assert.equal((await admin('POST', '/admin/users', { name: 'A', email: 'a@schule.de', role: 'chef' })).status, 400);
  assert.equal((await admin('POST', '/admin/users', { name: 'A', email: 'ZWEI@schule.de' })).status, 409);
  r = await admin('POST', '/admin/users', { name: 'Herr Neu', email: 'Neu@Schule.de', role: 'teacher' });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const { user, password: temp } = r.data;
  assert.match(temp, /^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
  const neu = client(base);
  r = await neu('POST', '/auth/login', { email: 'neu@schule.de', password: temp });
  assert.equal(r.data.teacher.mustChangePassword, true);
  assert.equal((await neu('GET', '/presentations')).status, 403);
  assert.equal((await neu('POST', '/auth/password', { currentPassword: 'falsch', newPassword: 'neuesPasswort' })).status, 403);
  assert.equal((await neu('POST', '/auth/password', { currentPassword: temp, newPassword: temp })).status, 400);
  assert.equal((await neu('POST', '/auth/password', { currentPassword: temp, newPassword: 'kurz' })).status, 400);
  const other = client(base);
  await other('POST', '/auth/login', { email: 'neu@schule.de', password: temp });
  assert.equal((await neu('POST', '/auth/password', { currentPassword: temp, newPassword: 'neuesPasswort' })).status, 200);
  assert.equal((await neu('GET', '/presentations')).status, 200);
  assert.equal((await other('GET', '/auth/me')).data.teacher, null, 'andere Geräte werden abgemeldet');
  assert.equal((await neu('PUT', '/auth/account', { name: 'Herr Neumann' })).data.teacher.name, 'Herr Neumann');

  // Bearbeiten
  assert.equal((await admin('PUT', `/admin/users/${user.id}`, { email: 'zwei@schule.de' })).status, 409);
  r = await admin('PUT', `/admin/users/${user.id}`, { email: 'neumann@schule.de' });
  assert.equal(r.data.user.email, 'neumann@schule.de');
  assert.equal(r.data.user.name, 'Herr Neumann', 'nicht gesendete Felder bleiben unverändert');

  // Die Administration kann sich nicht aussperren
  assert.equal((await admin('PUT', `/admin/users/${adminId}`, { role: 'teacher' })).status, 409);
  assert.equal((await admin('PUT', `/admin/users/${adminId}`, { active: false })).status, 409);
  assert.equal((await admin('DELETE', `/admin/users/${adminId}`)).status, 409);
  assert.equal((await admin('POST', `/admin/users/${adminId}/password`, {})).status, 409);
  assert.equal((await admin('PUT', '/admin/users/gibtsnicht', { name: 'X' })).status, 404);

  // Sperren meldet ab, beendet die laufende Sitzung und verhindert die Anmeldung
  const pres = (await neu('POST', '/presentations', { title: 'Brüche', folder: 'Mathe 6b' })).data;
  await neu('POST', `/presentations/${pres.id}/live`, {});
  assert.equal((await admin('PUT', `/admin/users/${user.id}`, { active: false })).data.user.active, false);
  assert.equal((await neu('GET', '/presentations')).status, 401);
  assert.equal((await neu('POST', '/auth/login', { email: 'neumann@schule.de', password: 'neuesPasswort' })).status, 403);
  assert.equal((await neu('POST', '/auth/login', { email: 'neumann@schule.de', password: 'falsch' })).status, 401, 'Sperre nur nach richtigem Passwort verraten');
  await admin('PUT', `/admin/users/${user.id}`, { active: true });
  assert.equal((await neu('POST', '/auth/login', { email: 'neumann@schule.de', password: 'neuesPasswort' })).status, 200);
  assert.ok((await neu('GET', '/sessions')).data[0].endedAt, 'Sitzung wurde beendet');

  // Passwort zurücksetzen hebt auch die Anmeldesperre nach zu vielen Versuchen auf
  for (let i = 0; i < 10; i++) await guest('POST', '/auth/login', { email: 'neumann@schule.de', password: 'falsch' });
  assert.equal((await guest('POST', '/auth/login', { email: 'neumann@schule.de', password: 'neuesPasswort' })).status, 429);
  r = await admin('POST', `/admin/users/${user.id}/password`, {});
  assert.equal((await neu('GET', '/auth/me')).data.teacher, null);
  assert.equal((await neu('POST', '/auth/login', { email: 'neumann@schule.de', password: 'neuesPasswort' })).status, 401);
  assert.equal((await neu('POST', '/auth/login', { email: 'neumann@schule.de', password: r.data.password })).status, 200);

  // Löschen: Inhalte übertragen (auch aus einer laufenden Sitzung) ...
  assert.equal((await admin('DELETE', `/admin/users/${user.id}?transfer=1`)).status, 200);
  assert.equal((await neu('GET', '/auth/me')).data.teacher, null);
  const moved = (await admin('GET', '/presentations')).data.find((p) => p.id === pres.id);
  assert.equal(moved.folder, 'Herr Neumann – Mathe 6b');
  assert.ok((await admin('GET', '/sessions')).data.some((s) => s.presentationId === pres.id));

  // ... oder mitlöschen, während eine Sitzung läuft
  await guest('POST', '/auth/login', { email: 'zwei@schule.de', password: 'geheim123' });
  const p2 = (await guest('POST', '/presentations', { title: 'Weg' })).data;
  await guest('POST', `/presentations/${p2.id}/live`, {});
  r = (await admin('GET', '/admin/users')).data.users.find((u) => u.id === zweiId);
  assert.deepEqual([r.presentations, r.results], [1, 1]);
  assert.equal((await admin('DELETE', `/admin/users/${zweiId}`)).status, 200);
  assert.equal((await admin('GET', '/admin/users')).data.users.length, 1);
  assert.ok(!(await admin('GET', '/presentations')).data.some((p) => p.id === p2.id));

  // Registrierung schließen
  assert.equal((await admin('PUT', '/admin/settings', { registrationOpen: false })).data.registrationOpen, false);
  assert.equal((await guest('GET', '/auth/me')).data.registrationOpen, false);
  const reg = { email: 'drei@schule.de', name: 'Drei', password: 'geheim123', registrationCode };
  assert.equal((await guest('POST', '/auth/register', reg)).status, 403);
  await admin('PUT', '/admin/settings', { registrationOpen: true });
  assert.equal((await guest('POST', '/auth/register', reg)).status, 200);
}
