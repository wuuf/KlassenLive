<?php
// Live-Sitzungen ohne WebSockets: Zustand in der Datenbank, Geräte fragen regelmäßig nach (Polling).
// Teilnehmende werden nur über ein gehashtes Zufallstoken erkannt; beim Beenden wird alles gelöscht
// außer den zusammengefassten Ergebnissen. Es werden keine IP-Adressen gespeichert.
declare(strict_types=1);

const IDLE_MS = 12 * 3600 * 1000;
const ONLINE_MS = 45000;
const ADJ = ['Blauer', 'Flinker', 'Schlauer', 'Mutiger', 'Fröhlicher', 'Wilder', 'Leiser', 'Grüner', 'Roter', 'Goldener', 'Starker', 'Schneller', 'Kluger', 'Bunter', 'Witziger', 'Ruhiger'];
const ANIMALS = ['Fuchs', 'Dachs', 'Luchs', 'Adler', 'Biber', 'Igel', 'Otter', 'Wal', 'Pinguin', 'Falke', 'Panda', 'Tiger', 'Koala', 'Delfin', 'Hirsch', 'Rabe'];

function fun_name(): string { return ADJ[random_int(0, count(ADJ) - 1)] . ' ' . ANIMALS[random_int(0, count(ANIMALS) - 1)]; }
function word_key(string $w): string { return preg_replace('/\s+/u', ' ', mb_strtolower(trim($w), 'UTF-8')) ?? ''; }

function empty_result(array $s) {
    switch ($s['type']) {
        case 'wordcloud': return ['words' => [], 'blocked' => [], 'respondents' => 0, 'total' => 0];
        case 'poll': return ['counts' => array_fill(0, count($s['options']), 0), 'respondents' => 0];
        case 'ranking': $n = count($s['items']); return ['points' => array_fill(0, $n, 0), 'firsts' => array_fill(0, $n, 0), 'respondents' => 0];
        case 'scale': return ['statements' => array_map(fn() => ['counts' => array_fill(0, $s['max'] - $s['min'] + 1, 0), 'sum' => 0, 'n' => 0], $s['statements']), 'respondents' => 0];
        default: return null;
    }
}

function new_code(): string {
    for ($i = 0; $i < 1000; $i++) {
        $c = (string) random_int(100000, 999999);
        if (!q('SELECT 1 FROM live_sessions WHERE code = ? AND ended_at IS NULL', [$c])->fetch()) return $c;
    }
    throw new RuntimeException('Kein freier Code');
}

/** Lädt eine laufende Sitzung. $lock: innerhalb von with_lock aufrufen (MySQL: FOR UPDATE). */
function load_session(string $code, bool $lock = false): ?array {
    $sql = 'SELECT * FROM live_sessions WHERE code = ? AND ended_at IS NULL' . ($lock && is_mysql() ? ' FOR UPDATE' : '');
    $row = q($sql, [preg_replace('/\D/', '', $code)])->fetch();
    if (!$row) return null;
    $snap = json_decode($row['snapshot'], true);
    $S = ['row' => $row, 'id' => $row['id'], 'code' => $row['code'], 'slides' => $snap['slides'], 'theme' => $snap['theme'],
        'fontScale' => $snap['fontScale'], 'settings' => $snap['settings'], 'state' => json_decode((string) $row['state'], true),
        'results' => json_decode($row['results'], true)];
    if (now_ms() - (int) $row['last_activity'] > IDLE_MS) { end_session($S); return null; }
    return $S;
}

function slide_by_id(array $S, string $id): ?array { foreach ($S['slides'] as $s) if ($s['id'] === $id) return $s; return null; }

/** Abgelaufene Timer schließen die Abstimmung. Liefert true, wenn sich etwas geändert hat. */
function apply_timers(array &$S): bool {
    $changed = false;
    foreach ($S['state']['slides'] as &$st) {
        if (!empty($st['timerEnd']) && $st['timerEnd'] <= now_ms()) { $st['locked'] = true; $st['timerEnd'] = null; $changed = true; }
    }
    unset($st);
    return $changed;
}

function save_session(array $S, bool $participantsToo): void {
    q('UPDATE live_sessions SET state = ?, results = ?, version = version + 1, pversion = pversion + ?, last_activity = ? WHERE id = ?',
        [json_encode($S['state'], JSON_UNESCAPED_UNICODE), json_encode($S['results'], JSON_UNESCAPED_UNICODE), $participantsToo ? 1 : 0, now_ms(), $S['id']]);
}

function start_or_get_session(array $teacher, array $pres, bool $restart): array {
    // Verwaiste Sitzungen aufräumen
    foreach (q('SELECT code FROM live_sessions WHERE ended_at IS NULL AND last_activity < ?', [now_ms() - IDLE_MS])->fetchAll() as $r) load_session($r['code']);
    $row = q('SELECT code FROM live_sessions WHERE presentation_id = ? AND ended_at IS NULL', [$pres['id']])->fetch();
    if ($row) {
        $S = load_session($row['code']);
        if ($S && !$restart) return $S;
        if ($S) end_session($S);
    }
    $data = json_decode($pres['data'], true);
    $state = ['current' => 0, 'pace' => 'teacher', 'slides' => []];
    $results = [];
    foreach ($data['slides'] as $s) {
        $state['slides'][$s['id']] = ['locked' => false, 'hidden' => false, 'revealed' => false, 'timerEnd' => null, 'openedAt' => null];
        $results[$s['id']] = empty_result($s);
    }
    $state['slides'][$data['slides'][0]['id']]['openedAt'] = now_ms();
    $id = new_id();
    $code = new_code();
    $snap = ['theme' => $data['theme'], 'fontScale' => $data['fontScale'], 'settings' => $data['settings'], 'slides' => $data['slides']];
    q('INSERT INTO live_sessions (id, code, presentation_id, teacher_id, title, snapshot, results, state, version, pversion, participants, started_at, last_activity)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 0, ?, ?)',
        [$id, $code, $pres['id'], $teacher['id'], $pres['title'], json_encode($snap, JSON_UNESCAPED_UNICODE), json_encode($results, JSON_UNESCAPED_UNICODE),
         json_encode($state, JSON_UNESCAPED_UNICODE), now_ms(), now_ms()]);
    return load_session($code);
}

function end_session(array $S): void {
    $n = (int) q('SELECT COUNT(*) FROM live_participants WHERE session_id = ?', [$S['id']])->fetchColumn();
    q('UPDATE live_sessions SET ended_at = ?, state = NULL, participants = ?, version = version + 1, pversion = pversion + 1 WHERE id = ?', [now_ms(), $n, $S['id']]);
    q('DELETE FROM live_participants WHERE session_id = ?', [$S['id']]);
}

function leaderboard(array $S): array {
    return array_map(fn($r) => ['nick' => $r['nick'], 'score' => (int) $r['score']],
        q('SELECT nick, score FROM live_participants WHERE session_id = ? AND score > 0 ORDER BY score DESC, nick ASC LIMIT 10', [$S['id']])->fetchAll());
}

function results_out(array $results): array {
    foreach ($results as $k => $r) if (is_array($r) && array_key_exists('words', $r)) $results[$k]['words'] = as_map($r['words']);
    return $results;
}

function presenter_state(array $S, int $version): array {
    $online = (int) q('SELECT COUNT(*) FROM live_participants WHERE session_id = ? AND last_seen > ?', [$S['id'], now_ms() - ONLINE_MS])->fetchColumn();
    return ['code' => $S['code'], 'id' => $S['id'], 'title' => $S['row']['title'], 'current' => $S['state']['current'], 'pace' => $S['state']['pace'],
        'state' => as_map($S['state']['slides']), 'results' => as_map(results_out($S['results'])), 'participantCount' => $online,
        'leaderboard' => leaderboard($S), 'serverNow' => now_ms(), 'ended' => false, 'version' => $version];
}

function participant_state(array $S, ?array $p, int $pversion): array {
    $slides = $S['state']['pace'] === 'self'
        ? array_values(array_filter($S['slides'], fn($s) => in_array($s['type'], INTERACTIVE, true)))
        : [$S['slides'][$S['state']['current']]];
    $lb = null;
    $out = [];
    foreach ($slides as $s) {
        $st = $S['state']['slides'][$s['id']];
        $o = participant_slide($s);
        $o['locked'] = (bool) $st['locked'];
        $o['timerRemaining'] = !empty($st['timerEnd']) ? max(0, $st['timerEnd'] - now_ms()) : null;
        if ($s['type'] === 'poll' && $s['correct'] && $st['revealed']) $o['correct'] = $s['correct'];
        if ($s['type'] === 'leaderboard') {
            $o['leaderboard'] = $lb ??= leaderboard($S);
            if ($p) $o['myScore'] = (int) $p['score'];
        }
        $out[] = $o;
    }
    return ['title' => $S['row']['title'], 'theme' => $S['theme'], 'pace' => $S['state']['pace'], 'slides' => $out,
        'currentId' => $S['slides'][$S['state']['current']]['id'], 'myAnswers' => as_map($p ? json_decode($p['answers'], true) : []),
        'nick' => $p['nick'] ?? null, 'allowNicknames' => $S['settings']['allowNicknames'], 'ended' => false, 'pversion' => $pversion];
}

function get_participant(array $S, string $token): ?array {
    $row = q('SELECT * FROM live_participants WHERE session_id = ? AND token_hash = ?', [$S['id'], hash('sha256', $token)])->fetch();
    return $row ?: null;
}

function valid_token($t): bool { return is_string($t) && preg_match('/^[\w-]{16,64}$/', $t) === 1; }

// ---------- Antworten ----------

function handle_submit(array &$S, array &$p, string $slideId, $value): array {
    $slide = slide_by_id($S, $slideId);
    if (!$slide || !in_array($slide['type'], INTERACTIVE, true)) return ['error' => 'Diese Folie nimmt keine Antworten an.'];
    if ($S['state']['pace'] === 'teacher' && $S['slides'][$S['state']['current']]['id'] !== $slideId) return ['error' => 'Diese Frage ist gerade nicht aktiv.'];
    $st = $S['state']['slides'][$slideId];
    if ($st['locked']) return ['error' => 'Die Abstimmung ist geschlossen.'];
    $answers = json_decode($p['answers'], true) ?: [];
    $r = &$S['results'][$slideId];
    $vals = is_array($value) ? array_values($value) : [$value];

    switch ($slide['type']) {
        case 'wordcloud':
            $already = $answers[$slideId] ?? [];
            if (count($already) >= $slide['maxEntries']) return ['error' => 'Du hast schon alle Begriffe abgeschickt.'];
            $words = array_slice(array_values(array_filter(array_map(fn($w) => preg_replace('/\s+/u', ' ', trim(clean_text(is_scalar($w) ? (string) $w : '', $slide['maxLength']))), $vals))), 0, $slide['maxEntries'] - count($already));
            if (!$words) return ['error' => 'Bitte einen Begriff eingeben.'];
            $rejected = []; $accepted = [];
            foreach ($words as $w) {
                $key = word_key($w);
                $bad = $S['settings']['profanityFilter'] ? is_profane($w, $S['settings']['blocklist']) : matches_blocklist($w, $S['settings']['blocklist']);
                if ($bad || in_array($key, $r['blocked'], true)) { $rejected[] = $w; continue; }
                $accepted[] = $w;
                if (!isset($r['words'][$key])) $r['words'][$key] = ['text' => $w, 'count' => 0];
                $r['words'][$key]['count']++;
                $r['total']++;
            }
            if ($accepted) {
                if (!$already) $r['respondents']++;
                $answers[$slideId] = array_merge($already, $accepted);
            }
            if (!$accepted) return ['error' => count($rejected) > 1 ? 'Diese Begriffe sind nicht erlaubt.' : 'Dieser Begriff ist nicht erlaubt.'];
            $p['answers'] = json_encode($answers, JSON_UNESCAPED_UNICODE);
            return ['ok' => true, 'rejected' => $rejected];

        case 'poll':
            if (isset($answers[$slideId])) return ['error' => 'Du hast schon abgestimmt.'];
            $picks = [];
            foreach ($vals as $i) if (is_int_like($i) && (int) $i >= 0 && (int) $i < count($slide['options'])) $picks[(int) $i] = true;
            $picks = array_keys($picks);
            if (!$slide['multiple']) $picks = array_slice($picks, 0, 1);
            if (!$picks) return ['error' => 'Bitte eine Antwort auswählen.'];
            foreach ($picks as $i) $r['counts'][$i]++;
            $r['respondents']++;
            $answers[$slideId] = $picks;
            if ($slide['correct']) {
                $ok = count($picks) === count($slide['correct']) && !array_diff($picks, $slide['correct']);
                if ($ok) {
                    $secs = (now_ms() - ($st['openedAt'] ?: now_ms())) / 1000;
                    $p['score'] = (int) $p['score'] + 100 + max(0, (int) round(50 - $secs));
                }
            }
            $p['answers'] = json_encode($answers, JSON_UNESCAPED_UNICODE);
            return ['ok' => true];

        case 'ranking':
            if (isset($answers[$slideId])) return ['error' => 'Du hast schon abgestimmt.'];
            $n = count($slide['items']);
            $order = array_map(fn($v) => is_int_like($v) ? (int) $v : -1, is_array($value) ? array_values($value) : []);
            $valid = count($order) === $n && count(array_unique($order)) === $n && !array_filter($order, fn($i) => $i < 0 || $i >= $n);
            if (!$valid) return ['error' => 'Bitte alle Elemente in eine Reihenfolge bringen.'];
            foreach ($order as $place => $item) $r['points'][$item] += $n - $place;
            $r['firsts'][$order[0]]++;
            $r['respondents']++;
            $answers[$slideId] = $order;
            $p['answers'] = json_encode($answers, JSON_UNESCAPED_UNICODE);
            return ['ok' => true];

        case 'scale':
            if (isset($answers[$slideId])) return ['error' => 'Du hast schon abgestimmt.'];
            $nums = is_array($value) ? array_values($value) : [];
            if (count($nums) !== count($slide['statements'])) return ['error' => 'Bitte alle Aussagen bewerten.'];
            foreach ($nums as $v) if (!is_int_like($v) || (int) $v < $slide['min'] || (int) $v > $slide['max']) return ['error' => 'Bitte alle Aussagen bewerten.'];
            foreach ($nums as $i => $v) {
                $v = (int) $v;
                $r['statements'][$i]['counts'][$v - $slide['min']]++;
                $r['statements'][$i]['sum'] += $v;
                $r['statements'][$i]['n']++;
            }
            $r['respondents']++;
            $answers[$slideId] = array_map('intval', $nums);
            $p['answers'] = json_encode($answers, JSON_UNESCAPED_UNICODE);
            return ['ok' => true];
    }
    return ['error' => 'Unbekannter Folientyp.'];
}

function rate_ok(array &$p): bool {
    $now = now_ms();
    $hits = array_values(array_filter(json_decode($p['hits'] ?: '[]', true) ?: [], fn($t) => $now - $t < 10000));
    if (count($hits) >= 12) { $p['hits'] = json_encode($hits); return false; }
    $hits[] = $now;
    $p['hits'] = json_encode($hits);
    return true;
}

function save_participant(array $p): void {
    q('UPDATE live_participants SET nick = ?, answers = ?, score = ?, hits = ?, last_seen = ? WHERE session_id = ? AND token_hash = ?',
        [$p['nick'], $p['answers'], $p['score'], $p['hits'], now_ms(), $p['session_id'], $p['token_hash']]);
}

// ---------- Endpunkt /api/rt ----------

function route_rt(): void {
    $b = body();
    $event = (string) ($b['event'] ?? '');
    $pl = is_array($b['payload'] ?? null) ? $b['payload'] : [];
    $code = preg_replace('/\D/', '', (string) ($pl['code'] ?? ''));

    if (str_starts_with($event, 'presenter:')) {
        $teacher = current_teacher();
        if (!$teacher) json_out(['error' => 'Sitzung nicht gefunden.']);

        if ($event === 'presenter:poll') {
            $row = q('SELECT version, ended_at, teacher_id, id FROM live_sessions WHERE code = ? AND teacher_id = ? ORDER BY started_at DESC LIMIT 1', [$code, $teacher['id']])->fetch();
            if (!$row) json_out(['error' => 'Sitzung nicht gefunden.']);
            if ($row['ended_at']) json_out(['state' => ['ended' => true, 'id' => $row['id']]]);
            $S = load_session($code);
            if (!$S) json_out(['state' => ['ended' => true, 'id' => $row['id']]]);
            if (apply_timers($S)) { with_lock(function () use ($code) { $T = load_session($code, true); if ($T && apply_timers($T)) save_session($T, true); }); $S = load_session($code); }
            $v = (int) $S['row']['version'];
            if ((int) ($pl['v'] ?? 0) === $v) {
                $online = (int) q('SELECT COUNT(*) FROM live_participants WHERE session_id = ? AND last_seen > ?', [$S['id'], now_ms() - ONLINE_MS])->fetchColumn();
                json_out(['unchanged' => true, 'participantCount' => $online, 'serverNow' => now_ms()]);
            }
            json_out(['state' => presenter_state($S, $v)]);
        }

        $result = with_lock(function () use ($event, $pl, $code, $teacher) {
            $S = load_session($code, true);
            if (!$S || $S['row']['teacher_id'] !== $teacher['id']) return ['error' => $event === 'presenter:join' ? 'Sitzung nicht gefunden.' : 'Sitzung ist beendet.'];
            $participants = true;
            $timersChanged = apply_timers($S);
            $slideId = (string) ($pl['slideId'] ?? '');
            switch ($event) {
                case 'presenter:join':
                    if ($timersChanged) save_session($S, true);
                    $S = load_session($code, true);
                    return ['ok' => true, 'slides' => $S['slides'], 'theme' => $S['theme'], 'fontScale' => $S['fontScale'], 'settings' => $S['settings'],
                        'state' => presenter_state($S, (int) $S['row']['version'])];
                case 'presenter:goto':
                    $i = $pl['index'] ?? null;
                    if (!is_int_like($i) || (int) $i < 0 || (int) $i >= count($S['slides'])) return ['ok' => true];
                    $S['state']['current'] = (int) $i;
                    $sid = $S['slides'][(int) $i]['id'];
                    if (empty($S['state']['slides'][$sid]['openedAt'])) $S['state']['slides'][$sid]['openedAt'] = now_ms();
                    break;
                case 'presenter:pace':
                    $S['state']['pace'] = ($pl['pace'] ?? '') === 'self' ? 'self' : 'teacher';
                    break;
                case 'presenter:slideState':
                    if (!isset($S['state']['slides'][$slideId])) return ['ok' => true];
                    $patch = is_array($pl['patch'] ?? null) ? $pl['patch'] : [];
                    foreach (['locked', 'hidden', 'revealed'] as $k) if (array_key_exists($k, $patch)) $S['state']['slides'][$slideId][$k] = (bool) $patch[$k];
                    if (($patch['locked'] ?? null) === true) $S['state']['slides'][$slideId]['timerEnd'] = null;
                    break;
                case 'presenter:timer':
                    if (!isset($S['state']['slides'][$slideId])) return ['ok' => true];
                    $secs = max(0, min(3600, (int) ($pl['seconds'] ?? 0)));
                    $S['state']['slides'][$slideId]['timerEnd'] = $secs ? now_ms() + $secs * 1000 : null;
                    if ($secs) $S['state']['slides'][$slideId]['locked'] = false;
                    break;
                case 'presenter:removeWord':
                    $r = &$S['results'][$slideId];
                    if (!is_array($r) || !array_key_exists('words', $r)) return ['ok' => true];
                    $k = word_key((string) ($pl['key'] ?? ''));
                    if (isset($r['words'][$k])) { $r['total'] -= $r['words'][$k]['count']; unset($r['words'][$k]); }
                    if (!in_array($k, $r['blocked'], true)) $r['blocked'][] = $k;
                    unset($r);
                    $participants = false;
                    break;
                case 'presenter:unblockWord':
                    $r = &$S['results'][$slideId];
                    if (!is_array($r) || !array_key_exists('blocked', $r)) return ['ok' => true];
                    $r['blocked'] = array_values(array_filter($r['blocked'], fn($k) => $k !== ($pl['key'] ?? null)));
                    unset($r);
                    $participants = false;
                    break;
                case 'presenter:reset':
                    $slide = slide_by_id($S, $slideId);
                    if (!$slide) return ['ok' => true];
                    $blocked = $S['results'][$slideId]['blocked'] ?? null;
                    $S['results'][$slideId] = empty_result($slide);
                    if ($blocked !== null) $S['results'][$slideId]['blocked'] = $blocked;
                    foreach (q('SELECT token_hash, answers FROM live_participants WHERE session_id = ?', [$S['id']])->fetchAll() as $row) {
                        $a = json_decode($row['answers'], true) ?: [];
                        if (isset($a[$slideId])) { unset($a[$slideId]); q('UPDATE live_participants SET answers = ? WHERE session_id = ? AND token_hash = ?', [json_encode(as_map($a), JSON_UNESCAPED_UNICODE), $S['id'], $row['token_hash']]); }
                    }
                    break;
                case 'presenter:end':
                    end_session($S);
                    return ['ok' => true];
                default:
                    return ['error' => 'Unbekannte Aktion.'];
            }
            save_session($S, $participants);
            return ['ok' => true];
        });
        json_out($result);
    }

    if (str_starts_with($event, 'participant:')) {
        $token = $pl['token'] ?? '';
        if (!valid_token($token)) json_out(['error' => 'Ungültige Sitzung. Bitte Seite neu laden.']);
        $th = hash('sha256', $token);

        if ($event === 'participant:poll') {
            $row = q('SELECT pversion FROM live_sessions WHERE code = ? AND ended_at IS NULL', [$code])->fetch();
            if (!$row) json_out(['ended' => true]);
            $S = load_session($code);
            if (!$S) json_out(['ended' => true]);
            $p = get_participant($S, $token);
            if (!$p) json_out(['rejoin' => true]);
            if (now_ms() - (int) $p['last_seen'] > 15000) q('UPDATE live_participants SET last_seen = ? WHERE session_id = ? AND token_hash = ?', [now_ms(), $S['id'], $th]);
            if (apply_timers($S)) { with_lock(function () use ($code) { $T = load_session($code, true); if ($T && apply_timers($T)) save_session($T, true); }); $S = load_session($code); }
            $pv = (int) $S['row']['pversion'];
            if ((int) ($pl['pv'] ?? 0) === $pv) json_out(['unchanged' => true]);
            json_out(['state' => participant_state($S, $p, $pv)]);
        }

        $result = with_lock(function () use ($event, $pl, $code, $token, $th) {
            $S = load_session($code, true);
            if (!$S) return ['error' => $event === 'participant:join' ? 'Zu diesem Code gibt es keine laufende Präsentation.' : 'Die Präsentation ist beendet.'];
            if (apply_timers($S)) save_session($S, true);
            $p = get_participant($S, $token);
            $allowNick = $S['settings']['allowNicknames'];
            $bl = $S['settings']['blocklist'];
            switch ($event) {
                case 'participant:join':
                    if (!$p) {
                        $count = (int) q('SELECT COUNT(*) FROM live_participants WHERE session_id = ?', [$S['id']])->fetchColumn();
                        if ($count >= 500) return ['error' => 'Diese Sitzung ist voll.'];
                        $p = ['session_id' => $S['id'], 'token_hash' => $th, 'nick' => fun_name(), 'answers' => '{}', 'score' => 0, 'hits' => '[]', 'last_seen' => now_ms()];
                        q('INSERT INTO live_participants (session_id, token_hash, nick, answers, score, hits, last_seen) VALUES (?, ?, ?, ?, 0, ?, ?)',
                            [$S['id'], $th, $p['nick'], '{}', '[]', now_ms()]);
                    }
                    if ($allowNick && !empty($pl['nick'])) {
                        $n = trim(clean_text($pl['nick'], 20));
                        if ($n !== '' && !is_profane($n, $bl)) $p['nick'] = $n;
                    }
                    save_participant($p);
                    q('UPDATE live_sessions SET version = version + 1, last_activity = ? WHERE id = ?', [now_ms(), $S['id']]);
                    return ['ok' => true, 'state' => participant_state($S, $p, (int) $S['row']['pversion'])];
                case 'participant:nick':
                    if (!$p || !$allowNick) return ['error' => 'Nicht möglich.'];
                    $n = trim(clean_text($pl['nick'] ?? '', 20));
                    if ($n === '') return ['error' => 'Bitte einen Namen eingeben.'];
                    if (is_profane($n, $bl)) return ['error' => 'Dieser Name ist nicht erlaubt.'];
                    $p['nick'] = $n;
                    save_participant($p);
                    q('UPDATE live_sessions SET version = version + 1 WHERE id = ?', [$S['id']]);
                    return ['ok' => true, 'state' => participant_state($S, $p, (int) $S['row']['pversion'])];
                case 'participant:submit':
                    if (!$p) return ['error' => 'Bitte neu beitreten.'];
                    if (!rate_ok($p)) { save_participant($p); return ['error' => 'Langsam! Bitte kurz warten.']; }
                    $res = handle_submit($S, $p, (string) ($pl['slideId'] ?? ''), $pl['value'] ?? null);
                    save_participant($p);
                    if (!empty($res['ok'])) save_session($S, false);
                    return $res + ['state' => participant_state($S, $p, (int) $S['row']['pversion'])];
            }
            return ['error' => 'Unbekannte Aktion.'];
        });
        json_out($result);
    }
    fail('Unbekannte Aktion.');
}
