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
    $row = q('SELECT t.id, t.email, t.name FROM auth_sessions s JOIN teachers t ON t.id = s.teacher_id WHERE s.token_hash = ? AND s.expires_at > ?',
        [hash('sha256', $tok), now_ms()])->fetch();
    return $t = ($row ?: null);
}

function require_teacher(): array {
    $t = current_teacher();
    if (!$t) fail('Bitte zuerst anmelden.', 401);
    return $t;
}

function start_session(string $teacherId): void {
    $tok = rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
    q('INSERT INTO auth_sessions (token_hash, teacher_id, expires_at) VALUES (?, ?, ?)', [hash('sha256', $tok), $teacherId, now_ms() + SESSION_DAYS * 86400000]);
    set_auth_cookie($tok, SESSION_DAYS * 86400);
}

function login_allowed(string $email): bool {
    $k = hash('sha256', 'login:' . $email);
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
        json_out(['teacher' => current_teacher(), 'registrationNeedsCode' => !empty($cfg['registration_code'])]);
    }
    if ($method === 'POST' && $path === 'auth/register') {
        $b = body();
        $email = strtolower(trim((string) ($b['email'] ?? '')));
        $name = mb_substr(trim((string) ($b['name'] ?? '')), 0, 80);
        $pw = (string) ($b['password'] ?? '');
        if (!empty($cfg['registration_code']) && !hash_equals((string) $cfg['registration_code'], (string) ($b['registrationCode'] ?? '')))
            fail('Der Registrierungscode ist falsch. Frag die Administration deiner Schule.', 403);
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) fail('Bitte eine gültige E-Mail-Adresse eingeben.');
        if ($name === '') fail('Bitte einen Namen eingeben.');
        if (strlen($pw) < 8) fail('Das Passwort muss mindestens 8 Zeichen haben.');
        if (q('SELECT 1 FROM teachers WHERE email = ?', [$email])->fetch()) fail('Für diese E-Mail-Adresse gibt es schon ein Konto.', 409);
        $id = new_id();
        q('INSERT INTO teachers (id, email, name, pw_hash, created_at) VALUES (?, ?, ?, ?, ?)', [$id, $email, $name, password_hash($pw, PASSWORD_DEFAULT), now_ms()]);
        start_session($id);
        json_out(['teacher' => ['id' => $id, 'email' => $email, 'name' => $name]]);
    }
    if ($method === 'POST' && $path === 'auth/login') {
        $b = body();
        $email = strtolower(trim((string) ($b['email'] ?? '')));
        $pw = (string) ($b['password'] ?? '');
        if (!login_allowed($email)) fail('Zu viele Versuche. Bitte in 15 Minuten erneut probieren.', 429);
        $row = q('SELECT * FROM teachers WHERE email = ?', [$email])->fetch();
        if (!$row || !password_verify($pw, $row['pw_hash'])) fail('E-Mail oder Passwort ist falsch.', 401);
        start_session($row['id']);
        json_out(['teacher' => ['id' => $row['id'], 'email' => $row['email'], 'name' => $row['name']]]);
    }
    if ($method === 'POST' && $path === 'auth/logout') {
        $tok = $_COOKIE[AUTH_COOKIE] ?? '';
        if ($tok) q('DELETE FROM auth_sessions WHERE token_hash = ?', [hash('sha256', $tok)]);
        set_auth_cookie('', 0);
        json_out(['ok' => true]);
    }
}
