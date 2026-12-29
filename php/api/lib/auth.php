<?php
// Lehrkraft-Login: E-Mail + Passwort (password_hash), httpOnly-Cookie mit zufälligem Token.
declare(strict_types=1);

const AUTH_COOKIE = 'pp_auth';
const SESSION_DAYS = 30;

function is_https(): bool {
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || ($_SERVER['SERVER_PORT'] ?? '') == 443
        || strtolower($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
}

function set_auth_cookie(string $value, int $maxAge): void {
    setcookie(AUTH_COOKIE, $value, ['expires' => $maxAge > 0 ? time() + $maxAge : time() - 3600, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax', 'secure' => is_https()]);
}

function current_teacher(): ?array {
    static $t = false;
    if ($t !== false) return $t;
    $tok = $_COOKIE[AUTH_COOKIE] ?? '';
    if (!$tok) return $t = null;
    $row = q('SELECT t.* FROM auth_sessions s JOIN teachers t ON t.id = s.teacher_id WHERE s.token_hash = ? AND s.expires_at > ? AND t.active = 1',
        [hash('sha256', $tok), now_ms()])->fetch();
    return $t = ($row ? teacher_json($row) : null);
}

function teacher_json(array $row): array {
    return ['id' => $row['id'], 'email' => $row['email'], 'name' => $row['name'], 'role' => $row['role'], 'mustChangePassword' => (bool) $row['must_change_pw']];
}

/** Angemeldet, aber evtl. noch mit vorläufigem Passwort (nur für die eigenen Kontofunktionen). */
function require_login(): array {
    $t = current_teacher();
    if (!$t) fail('Bitte zuerst anmelden.', 401);
    return $t;
}

function require_teacher(): array {
    $t = require_login();
    if ($t['mustChangePassword']) fail('Bitte zuerst ein eigenes Passwort festlegen.', 403);
    return $t;
}

function require_admin(): array {
    $t = require_teacher();
    if ($t['role'] !== 'admin') fail('Dafür brauchst du Administrationsrechte.', 403);
    return $t;
}

function clean_email($v): string {
    $email = is_string($v) ? strtolower(trim($v)) : '';
    if (strlen($email) > 190 || !filter_var($email, FILTER_VALIDATE_EMAIL)) fail('Bitte eine gültige E-Mail-Adresse eingeben.');
    return $email;
}

function clean_name($v): string {
    $name = trim(clean_text($v, 80));
    if ($name === '') fail('Bitte einen Namen eingeben.');
    return $name;
}

/** Selbstregistrierung erlaubt? Das allererste Konto darf immer angelegt werden. */
function registration_open(): bool {
    return setting('registration', 'open') === 'open' || !q('SELECT 1 FROM teachers LIMIT 1')->fetch();
}

/** Notfall-Zugang: das Konto aus config.php (admin_email). */
function is_config_admin(string $email): bool {
    $a = strtolower(trim((string) (config()['admin_email'] ?? '')));
    return $a !== '' && $a === $email;
}

function start_session(string $teacherId): void {
    $tok = rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
    q('DELETE FROM auth_sessions WHERE expires_at < ?', [now_ms()]);
    q('INSERT INTO auth_sessions (token_hash, teacher_id, expires_at) VALUES (?, ?, ?)', [hash('sha256', $tok), $teacherId, now_ms() + SESSION_DAYS * 86400000]);
    set_auth_cookie($tok, SESSION_DAYS * 86400);
}

function login_key(string $email): string { return hash('sha256', 'login:' . $email); }

function login_allowed(string $email): bool {
    $k = login_key($email);
    $since = now_ms() - 15 * 60000;
    q('DELETE FROM login_attempts WHERE ts < ?', [$since]);
    $n = (int) q('SELECT COUNT(*) FROM login_attempts WHERE k = ?', [$k])->fetchColumn();
    if ($n >= 10) return false;
    q('INSERT INTO login_attempts (k, ts) VALUES (?, ?)', [$k, now_ms()]);
    return true;
}

function route_auth(string $method, string $path): void {
    $cfg = config();
    if ($method === 'GET' && $path === 'auth/me') {
        json_out(['teacher' => current_teacher(), 'registrationNeedsCode' => !empty($cfg['registration_code']), 'registrationOpen' => registration_open()]);
    }
    if ($method === 'POST' && $path === 'auth/register') {
        $b = body();
        if (!registration_open()) fail('Die Registrierung ist geschlossen. Bitte die Administration, ein Konto für dich anzulegen.', 403);
        if (!empty($cfg['registration_code']) && !hash_equals((string) $cfg['registration_code'], (string) ($b['registrationCode'] ?? '')))
            fail('Der Registrierungscode ist falsch. Frag die Administration deiner Schule.', 403);
        $email = clean_email($b['email'] ?? '');
        $name = clean_name($b['name'] ?? '');
        $pw = (string) ($b['password'] ?? '');
        if (strlen($pw) < 8) fail('Das Passwort muss mindestens 8 Zeichen haben.');
        if (q('SELECT 1 FROM teachers WHERE email = ?', [$email])->fetch()) fail('Für diese E-Mail-Adresse gibt es schon ein Konto.', 409);
        $id = new_id();
        // Das erste Konto einer neuen Installation verwaltet die anderen.
        $role = is_config_admin($email) || !q('SELECT 1 FROM teachers LIMIT 1')->fetch() ? 'admin' : 'teacher';
        q('INSERT INTO teachers (id, email, name, pw_hash, created_at, role) VALUES (?, ?, ?, ?, ?, ?)', [$id, $email, $name, password_hash($pw, PASSWORD_DEFAULT), now_ms(), $role]);
        start_session($id);
        json_out(['teacher' => ['id' => $id, 'email' => $email, 'name' => $name, 'role' => $role, 'mustChangePassword' => false]]);
    }
    if ($method === 'POST' && $path === 'auth/login') {
        $b = body();
        $email = strtolower(trim((string) ($b['email'] ?? '')));
        $pw = (string) ($b['password'] ?? '');
        if (!login_allowed($email)) fail('Zu viele Versuche. Bitte in 15 Minuten erneut probieren.', 429);
        $row = q('SELECT * FROM teachers WHERE email = ?', [$email])->fetch();
        if (!$row || !password_verify($pw, $row['pw_hash'])) fail('E-Mail oder Passwort ist falsch.', 401);
        if (is_config_admin($email) && ($row['role'] !== 'admin' || !$row['active'])) {
            q("UPDATE teachers SET role = 'admin', active = 1 WHERE id = ?", [$row['id']]);
            $row['role'] = 'admin';
            $row['active'] = 1;
        }
        if (!$row['active']) fail('Dieses Konto ist gesperrt. Bitte wende dich an die Administration.', 403);
        start_session($row['id']);
        json_out(['teacher' => teacher_json($row)]);
    }
    if ($method === 'PUT' && $path === 'auth/account') {
        $t = require_login();
        $t['name'] = clean_name(body()['name'] ?? '');
        q('UPDATE teachers SET name = ? WHERE id = ?', [$t['name'], $t['id']]);
        json_out(['teacher' => $t]);
    }
    if ($method === 'POST' && $path === 'auth/password') {
        $t = require_login();
        $b = body();
        $old = (string) ($b['currentPassword'] ?? '');
        $new = (string) ($b['newPassword'] ?? '');
        if (!login_allowed('pw:' . $t['id'])) fail('Zu viele Versuche. Bitte in 15 Minuten erneut probieren.', 429);
        $hash = q('SELECT pw_hash FROM teachers WHERE id = ?', [$t['id']])->fetchColumn();
        if (!password_verify($old, $hash)) fail('Das bisherige Passwort ist falsch.', 403);
        if (strlen($new) < 8) fail('Das neue Passwort muss mindestens 8 Zeichen haben.');
        if ($new === $old) fail('Bitte ein anderes Passwort als bisher wählen.');
        q('UPDATE teachers SET pw_hash = ?, must_change_pw = 0 WHERE id = ?', [password_hash($new, PASSWORD_DEFAULT), $t['id']]);
        // Alle anderen Geräte abmelden
        q('DELETE FROM auth_sessions WHERE teacher_id = ? AND token_hash <> ?', [$t['id'], hash('sha256', $_COOKIE[AUTH_COOKIE] ?? '')]);
        $t['mustChangePassword'] = false;
        json_out(['teacher' => $t]);
    }
    if ($method === 'POST' && $path === 'auth/logout') {
        $tok = $_COOKIE[AUTH_COOKIE] ?? '';
        if ($tok) q('DELETE FROM auth_sessions WHERE token_hash = ?', [hash('sha256', $tok)]);
        set_auth_cookie('', 0);
        json_out(['ok' => true]);
    }
}
