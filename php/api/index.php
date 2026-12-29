<?php
// KlassenLive – PHP-API für Shared Hosting (z. B. Hetzner Webhosting).
// Datenschutz: keine IP-Speicherung, keine Protokolle, keine Drittanbieter.
declare(strict_types=1);

require __DIR__ . '/lib/util.php';
require __DIR__ . '/lib/db.php';
require __DIR__ . '/lib/profanity.php';
require __DIR__ . '/lib/slides.php';
require __DIR__ . '/lib/auth.php';
require __DIR__ . '/lib/live.php';
require __DIR__ . '/lib/admin.php';

function config(): array {
    static $c = null;
    if ($c !== null) return $c;
    $file = __DIR__ . '/config.php';
    if (!is_file($file)) fail('Die Datei api/config.php fehlt. Bitte config.sample.php kopieren und ausfüllen.', 500);
    return $c = require $file;
}

/** Betreiberangaben für Impressum und Datenschutzerklärung. null, solange betreiber.php fehlt. */
function operator_info(): ?array {
    $file = __DIR__ . '/betreiber.php';
    if (!is_file($file)) return null;
    $o = require $file;
    return ['name' => (string) ($o['name'] ?? ''), 'address' => array_values((array) ($o['address'] ?? [])), 'email' => (string) ($o['email'] ?? ''),
        'note' => (string) ($o['note'] ?? ''), 'hosting' => (string) ($o['hosting'] ?? ''), 'mailProvider' => (string) ($o['mail_provider'] ?? ''),
        'logDays' => isset($o['log_days']) ? (int) $o['log_days'] : null, 'authority' => (string) ($o['authority'] ?? '')];
}

header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');

set_exception_handler(function (Throwable $e) {
    error_log('KlassenLive: ' . $e->getMessage());
    if (!headers_sent()) json_out(['error' => 'Serverfehler.'], 500);
});

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$uri = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$pos = strpos($uri, '/api/');
$path = $pos === false ? '' : trim(substr($uri, $pos + 5), '/');
if ($path === '' && isset($_GET['r'])) $path = trim((string) $_GET['r'], '/');

// Nur JSON-Anfragen (Schutz gegen Cross-Site-Formulare)
if (!in_array($method, ['GET', 'DELETE'], true) && stripos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') !== 0) fail('Nur JSON-Anfragen erlaubt.', 415);

if (str_starts_with($path, 'auth/')) { route_auth($method, $path); fail('Nicht gefunden.', 404); }

if (str_starts_with($path, 'admin/')) { route_admin($method, $path); fail('Nicht gefunden.', 404); }

if ($path === 'rt' && $method === 'POST') route_rt();

if ($path === 'config') {
    $cfg = config();
    json_out(['publicUrl' => $cfg['public_url'] ?? null, 'lanUrls' => [], 'transport' => 'poll', 'operator' => operator_info(),
        'templates' => array_map(fn($k, $t) => ['key' => $k, 'title' => $t['title']], array_keys(templates()), templates())]);
}

// ---------- Präsentationen ----------

function own_presentation(array $t, string $id): array {
    $row = q('SELECT * FROM presentations WHERE id = ? AND teacher_id = ?', [$id, $t['id']])->fetch();
    if (!$row) fail('Präsentation nicht gefunden.', 404);
    return $row;
}

function active_code(string $presId): ?string {
    $r = q('SELECT code FROM live_sessions WHERE presentation_id = ? AND ended_at IS NULL', [$presId])->fetch();
    return $r['code'] ?? null;
}

function pres_json(array $row): array {
    return ['id' => $row['id'], 'title' => $row['title'], 'folder' => $row['folder'], 'data' => json_decode($row['data'], true),
        'createdAt' => (int) $row['created_at'], 'updatedAt' => (int) $row['updated_at'], 'liveCode' => active_code($row['id'])];
}

if (preg_match('#^presentations(?:/([\w-]+))?(?:/(duplicate|live))?$#', $path, $m)) {
    $t = require_teacher();
    $id = $m[1] ?? '';
    $action = $m[2] ?? '';
    $b = body();
    if ($id === '' && $method === 'GET') {
        $rows = q('SELECT id, title, folder, data, updated_at FROM presentations WHERE teacher_id = ? ORDER BY updated_at DESC', [$t['id']])->fetchAll();
        json_out(array_map(function ($r) {
            $d = json_decode($r['data'], true);
            $first = $d['slides'][0] ?? null;
            if ($first) $first['image'] = '';
            return ['id' => $r['id'], 'title' => $r['title'], 'folder' => $r['folder'], 'updatedAt' => (int) $r['updated_at'], 'theme' => $d['theme'],
                'slideCount' => count($d['slides']), 'firstSlide' => $first, 'liveCode' => active_code($r['id'])];
        }, $rows));
    }
    if ($id === '' && $method === 'POST') {
        $tp = template_data($b['template'] ?? null);
        $nid = new_id();
        $title = trim(clean_text($b['title'] ?? '', 200)) ?: $tp['title'];
        q('INSERT INTO presentations (id, teacher_id, title, folder, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [$nid, $t['id'], $title, trim(clean_text($b['folder'] ?? '', 80)), json_encode($tp['data'], JSON_UNESCAPED_UNICODE), now_ms(), now_ms()]);
        json_out(pres_json(own_presentation($t, $nid)));
    }
    $row = own_presentation($t, $id);
    if ($action === '' && $method === 'GET') json_out(pres_json($row));
    if ($action === '' && $method === 'PUT') {
        $title = array_key_exists('title', $b) ? (trim(clean_text($b['title'], 200)) ?: 'Ohne Titel') : $row['title'];
        $folder = array_key_exists('folder', $b) ? trim(clean_text($b['folder'], 80)) : $row['folder'];
        $data = array_key_exists('data', $b) ? json_encode(sanitize_data($b['data']), JSON_UNESCAPED_UNICODE) : $row['data'];
        q('UPDATE presentations SET title = ?, folder = ?, data = ?, updated_at = ? WHERE id = ?', [$title, $folder, $data, now_ms(), $row['id']]);
        json_out(pres_json(own_presentation($t, $id)));
    }
    if ($action === '' && $method === 'DELETE') {
        q('DELETE FROM presentations WHERE id = ?', [$row['id']]);
        json_out(['ok' => true]);
    }
    if ($action === 'duplicate' && $method === 'POST') {
        $d = json_decode($row['data'], true);
        foreach ($d['slides'] as &$s) $s['id'] = new_id();
        unset($s);
        $nid = new_id();
        q('INSERT INTO presentations (id, teacher_id, title, folder, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [$nid, $t['id'], $row['title'] . ' (Kopie)', $row['folder'], json_encode($d, JSON_UNESCAPED_UNICODE), now_ms(), now_ms()]);
        json_out(pres_json(own_presentation($t, $nid)));
    }
    if ($action === 'live' && $method === 'POST') {
        $S = start_or_get_session($t, $row, !empty($b['restart']));
        json_out(['code' => $S['code'], 'sessionId' => $S['id']]);
    }
    fail('Nicht gefunden.', 404);
}

// ---------- Ergebnisse ----------

if (preg_match('#^sessions(?:/([\w-]+))?$#', $path, $m)) {
    $t = require_teacher();
    $id = $m[1] ?? '';
    if ($id === '' && $method === 'GET') {
        $rows = q('SELECT id, code, presentation_id, title, participants, started_at, ended_at FROM live_sessions WHERE teacher_id = ? ORDER BY started_at DESC LIMIT 200', [$t['id']])->fetchAll();
        json_out(array_map(fn($r) => ['id' => $r['id'], 'code' => $r['code'], 'presentationId' => $r['presentation_id'], 'title' => $r['title'],
            'participants' => (int) $r['participants'], 'startedAt' => (int) $r['started_at'], 'endedAt' => $r['ended_at'] ? (int) $r['ended_at'] : null], $rows));
    }
    $r = q('SELECT * FROM live_sessions WHERE id = ? AND teacher_id = ?', [$id, $t['id']])->fetch();
    if (!$r) fail('Ergebnis nicht gefunden.', 404);
    if ($method === 'GET') {
        $snap = json_decode($r['snapshot'], true);
        $n = $r['ended_at'] ? (int) $r['participants'] : (int) q('SELECT COUNT(*) FROM live_participants WHERE session_id = ?', [$r['id']])->fetchColumn();
        json_out(['id' => $r['id'], 'title' => $r['title'], 'code' => $r['code'], 'participants' => $n, 'startedAt' => (int) $r['started_at'],
            'endedAt' => $r['ended_at'] ? (int) $r['ended_at'] : null, 'theme' => $snap['theme'], 'fontScale' => $snap['fontScale'],
            'slides' => $snap['slides'], 'results' => as_map(results_out(json_decode($r['results'], true)))]);
    }
    if ($method === 'DELETE') {
        if (!$r['ended_at']) fail('Die Sitzung läuft noch. Bitte zuerst beenden.', 409);
        q('DELETE FROM live_sessions WHERE id = ?', [$r['id']]);
        json_out(['ok' => true]);
    }
}

fail('Nicht gefunden.', 404);
