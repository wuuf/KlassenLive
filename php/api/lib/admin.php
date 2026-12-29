<?php
// Nutzerverwaltung: Lehrkräfte-Konten anlegen, bearbeiten, sperren, löschen (nur Administration).
// Datensparsamkeit: Die Administration sieht nur Kontodaten und Anzahlen, keine Inhalte und keine Anmeldezeiten.
declare(strict_types=1);

/** Vorläufiges Passwort ohne verwechselbare Zeichen (l/1, o/0). Muss bei der ersten Anmeldung geändert werden. */
function temp_password(): string {
    $chars = 'abcdefghijkmnpqrstuvwxyz23456789';
    $s = '';
    for ($i = 0; $i < 12; $i++) $s .= ($i && $i % 4 === 0 ? '-' : '') . $chars[random_int(0, strlen($chars) - 1)];
    return $s;
}

function admin_users(?string $id = null): array {
    $rows = q('SELECT t.id, t.name, t.email, t.role, t.active, t.must_change_pw, t.created_at,
            (SELECT COUNT(*) FROM presentations p WHERE p.teacher_id = t.id) AS presentations,
            (SELECT COUNT(*) FROM live_sessions l WHERE l.teacher_id = t.id) AS results
        FROM teachers t' . ($id === null ? '' : ' WHERE t.id = ?') . ' ORDER BY t.name, t.email', $id === null ? [] : [$id])->fetchAll();
    return array_map(fn($r) => ['id' => $r['id'], 'name' => $r['name'], 'email' => $r['email'], 'role' => $r['role'], 'active' => (bool) $r['active'],
        'mustChangePassword' => (bool) $r['must_change_pw'], 'createdAt' => (int) $r['created_at'],
        'presentations' => (int) $r['presentations'], 'results' => (int) $r['results']], $rows);
}

function clean_role($v): string {
    if (!in_array($v, ['teacher', 'admin'], true)) fail('Unbekannte Rolle.');
    return $v;
}

function end_sessions_of(string $teacherId): void {
    foreach (q('SELECT id FROM live_sessions WHERE teacher_id = ? AND ended_at IS NULL', [$teacherId])->fetchAll() as $r) end_session($r);
}

function route_admin(string $method, string $path): void {
    $me = require_admin();
    $b = body();

    if ($path === 'admin/settings' && $method === 'PUT') {
        set_setting('registration', !empty($b['registrationOpen']) ? 'open' : 'closed');
        json_out(['registrationOpen' => registration_open()]);
    }
    if (!preg_match('#^admin/users(?:/([\w-]+))?(?:/(password))?$#', $path, $m)) return;
    $id = $m[1] ?? '';
    $action = $m[2] ?? '';

    if ($id === '' && $method === 'GET') {
        json_out(['users' => admin_users(), 'registrationOpen' => registration_open(), 'registrationNeedsCode' => !empty(config()['registration_code'])]);
    }
    if ($id === '' && $method === 'POST') {
        $name = clean_name($b['name'] ?? '');
        $email = clean_email($b['email'] ?? '');
        $role = clean_role($b['role'] ?? 'teacher');
        if (q('SELECT 1 FROM teachers WHERE email = ?', [$email])->fetch()) fail('Für diese E-Mail-Adresse gibt es schon ein Konto.', 409);
        $nid = new_id();
        $pw = temp_password();
        q('INSERT INTO teachers (id, email, name, pw_hash, created_at, role, must_change_pw) VALUES (?, ?, ?, ?, ?, ?, 1)',
            [$nid, $email, $name, password_hash($pw, PASSWORD_DEFAULT), now_ms(), $role]);
        json_out(['user' => admin_users($nid)[0], 'password' => $pw]);
    }

    $user = $id === '' ? null : (admin_users($id)[0] ?? null);
    if (!$user) fail('Konto nicht gefunden.', 404);
    $self = $user['id'] === $me['id'];

    if ($action === 'password' && $method === 'POST') {
        if ($self) fail('Dein eigenes Passwort änderst du unter „Mein Konto“.', 409);
        $pw = temp_password();
        q('UPDATE teachers SET pw_hash = ?, must_change_pw = 1 WHERE id = ?', [password_hash($pw, PASSWORD_DEFAULT), $id]);
        q('DELETE FROM auth_sessions WHERE teacher_id = ?', [$id]);
        q('DELETE FROM login_attempts WHERE k = ?', [login_key($user['email'])]);
        json_out(['user' => admin_users($id)[0], 'password' => $pw]);
    }
    if ($action !== '') return;

    if ($method === 'PUT') {
        $name = array_key_exists('name', $b) ? clean_name($b['name']) : $user['name'];
        $email = array_key_exists('email', $b) ? clean_email($b['email']) : $user['email'];
        $role = array_key_exists('role', $b) ? clean_role($b['role']) : $user['role'];
        $active = array_key_exists('active', $b) ? (bool) $b['active'] : $user['active'];
        // Damit bleibt immer mindestens eine Administration übrig.
        if ($self && ($role !== 'admin' || !$active)) fail('Du kannst dir nicht selbst die Administrationsrechte entziehen oder dich sperren.', 409);
        if (q('SELECT 1 FROM teachers WHERE email = ? AND id <> ?', [$email, $id])->fetch()) fail('Für diese E-Mail-Adresse gibt es schon ein Konto.', 409);
        with_lock(function () use ($id, $name, $email, $role, $active) {
            q('UPDATE teachers SET name = ?, email = ?, role = ?, active = ? WHERE id = ?', [$name, $email, $role, $active ? 1 : 0, $id]);
            if (!$active) {
                q('DELETE FROM auth_sessions WHERE teacher_id = ?', [$id]);
                end_sessions_of($id);
            }
        });
        json_out(['user' => admin_users($id)[0]]);
    }

    if ($method === 'DELETE') {
        if ($self) fail('Du kannst dein eigenes Konto nicht löschen.', 409);
        $transfer = ($_GET['transfer'] ?? '') === '1';
        with_lock(function () use ($id, $user, $me, $transfer) {
            end_sessions_of($id);
            if ($transfer) {
                foreach (q('SELECT id, folder FROM presentations WHERE teacher_id = ?', [$id])->fetchAll() as $p) {
                    $folder = mb_substr($user['name'] . ($p['folder'] !== '' ? ' – ' . $p['folder'] : ''), 0, 80);
                    q('UPDATE presentations SET teacher_id = ?, folder = ? WHERE id = ?', [$me['id'], $folder, $p['id']]);
                }
                q('UPDATE live_sessions SET teacher_id = ? WHERE teacher_id = ?', [$me['id'], $id]);
            } else {
                q('DELETE FROM presentations WHERE teacher_id = ?', [$id]);
                q('DELETE FROM live_sessions WHERE teacher_id = ?', [$id]);
            }
            q('DELETE FROM auth_sessions WHERE teacher_id = ?', [$id]);
            q('DELETE FROM login_attempts WHERE k = ?', [login_key($user['email'])]);
            q('DELETE FROM teachers WHERE id = ?', [$id]);
        });
        json_out(['ok' => true]);
    }
}
