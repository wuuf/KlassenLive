<?php
// Hilfsfunktionen für die PHP-Variante von KlassenLive.
declare(strict_types=1);

function now_ms(): int { return (int) floor(microtime(true) * 1000); }

function json_out($data, int $status = 200): never {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function fail(string $msg, int $status = 400): never { json_out(['error' => $msg], $status); }

function body(): array {
    static $b = null;
    if ($b !== null) return $b;
    $raw = file_get_contents('php://input') ?: '';
    $b = $raw === '' ? [] : (json_decode($raw, true) ?? []);
    if (!is_array($b)) $b = [];
    return $b;
}

function new_id(): string {
    $d = random_bytes(16);
    $d[6] = chr((ord($d[6]) & 0x0f) | 0x40);
    $d[8] = chr((ord($d[8]) & 0x3f) | 0x80);
    return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($d), 4));
}

function clean_text($v, int $max = 500): string {
    if (is_array($v) || is_object($v)) $v = '';
    $s = (string) ($v ?? '');
    if (!mb_check_encoding($s, 'UTF-8')) $s = mb_convert_encoding($s, 'UTF-8', 'UTF-8');
    $s = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', $s) ?? '';
    return mb_substr($s, 0, $max);
}

function clamp_int($v, int $min, int $max, int $fallback): int {
    if (!is_numeric($v)) return $fallback;
    return max($min, min($max, (int) $v));
}

function is_int_like($v): bool { return is_int($v) || (is_float($v) && floor($v) == $v) || (is_string($v) && preg_match('/^-?\d+$/', $v)); }

/** Leere PHP-Arrays als JSON-Objekt ausgeben, wo das Frontend ein Objekt erwartet. */
function as_map($a) { return (is_array($a) && $a === []) ? new stdClass() : $a; }
