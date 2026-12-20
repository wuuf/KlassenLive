<?php
// Folienmodell: Standardwerte, Validierung, Vorlagen, Schüleransicht (wie server/slides.js).
declare(strict_types=1);

const SLIDE_TYPES = ['text', 'wordcloud', 'poll', 'ranking', 'scale', 'leaderboard'];
const INTERACTIVE = ['wordcloud', 'poll', 'ranking', 'scale'];
const THEMES = ['hell', 'dunkel', 'tafel', 'kontrast', 'sand'];
const MAX_IMAGE = 2000000;

function clean_image($v): string {
    return is_string($v) && strlen($v) <= MAX_IMAGE && preg_match('#^data:image/(png|jpe?g|gif|webp|svg\+xml);base64,#', $v) ? $v : '';
}

function default_slide(string $type): array {
    $id = new_id();
    switch ($type) {
        case 'wordcloud': return ['id' => $id, 'type' => $type, 'question' => 'Was fällt dir zum Thema ein?', 'maxEntries' => 3, 'maxLength' => 25];
        case 'poll': return ['id' => $id, 'type' => $type, 'question' => 'Welche Antwort stimmt?', 'multiple' => false, 'chart' => 'bar', 'correct' => [],
            'options' => [['text' => 'Antwort A', 'image' => ''], ['text' => 'Antwort B', 'image' => ''], ['text' => 'Antwort C', 'image' => '']]];
        case 'ranking': return ['id' => $id, 'type' => $type, 'question' => 'Bringe in deine Reihenfolge:', 'items' => ['Punkt 1', 'Punkt 2', 'Punkt 3']];
        case 'scale': return ['id' => $id, 'type' => $type, 'question' => 'Wie sehr stimmst du zu?', 'statements' => ['Ich habe das Thema verstanden.'],
            'min' => 1, 'max' => 5, 'minLabel' => 'Stimme gar nicht zu', 'maxLabel' => 'Stimme voll zu'];
        case 'leaderboard': return ['id' => $id, 'type' => $type, 'title' => 'Bestenliste'];
        default: return ['id' => $id, 'type' => 'text', 'layout' => 'content', 'title' => 'Neue Folie', 'subtitle' => '', 'body' => '', 'image' => ''];
    }
}

function sanitize_slide($s): array {
    if (!is_array($s)) $s = [];
    $type = in_array($s['type'] ?? '', SLIDE_TYPES, true) ? $s['type'] : 'text';
    $id = is_string($s['id'] ?? null) && preg_match('/^[\w-]{6,64}$/', $s['id']) ? $s['id'] : new_id();
    $list = fn($v) => is_array($v) ? array_values($v) : [];
    switch ($type) {
        case 'wordcloud':
            return ['id' => $id, 'type' => $type, 'question' => clean_text($s['question'] ?? '', 300),
                'maxEntries' => clamp_int($s['maxEntries'] ?? null, 1, 5, 3), 'maxLength' => clamp_int($s['maxLength'] ?? null, 3, 60, 25)];
        case 'poll':
            $options = array_map(fn($o) => ['text' => clean_text(is_array($o) ? ($o['text'] ?? '') : $o, 200), 'image' => clean_image(is_array($o) ? ($o['image'] ?? '') : '')], array_slice($list($s['options'] ?? []), 0, 8));
            while (count($options) < 2) $options[] = ['text' => 'Antwort ' . (count($options) + 1), 'image' => ''];
            $correct = [];
            foreach ($list($s['correct'] ?? []) as $i) if (is_int_like($i) && (int) $i >= 0 && (int) $i < count($options)) $correct[(int) $i] = true;
            $correct = array_keys($correct);
            $multiple = !empty($s['multiple']);
            return ['id' => $id, 'type' => $type, 'question' => clean_text($s['question'] ?? '', 300), 'options' => $options, 'multiple' => $multiple,
                'correct' => $multiple ? $correct : array_slice($correct, 0, 1), 'chart' => ($s['chart'] ?? '') === 'pie' ? 'pie' : 'bar'];
        case 'ranking':
            $items = array_map(fn($t) => clean_text($t, 120), array_slice($list($s['items'] ?? []), 0, 6));
            while (count($items) < 2) $items[] = 'Punkt ' . (count($items) + 1);
            return ['id' => $id, 'type' => $type, 'question' => clean_text($s['question'] ?? '', 300), 'items' => $items];
        case 'scale':
            $st = array_map(fn($t) => clean_text($t, 200), array_slice($list($s['statements'] ?? []), 0, 5));
            if (!$st) $st = ['Aussage'];
            $min = clamp_int($s['min'] ?? null, 0, 1, 1);
            $max = clamp_int($s['max'] ?? null, $min + 2, 10, 5);
            return ['id' => $id, 'type' => $type, 'question' => clean_text($s['question'] ?? '', 300), 'statements' => $st, 'min' => $min, 'max' => $max,
                'minLabel' => clean_text($s['minLabel'] ?? '', 60), 'maxLabel' => clean_text($s['maxLabel'] ?? '', 60)];
        case 'leaderboard':
            return ['id' => $id, 'type' => $type, 'title' => clean_text($s['title'] ?? '', 200) ?: 'Bestenliste'];
        default:
            return ['id' => $id, 'type' => 'text', 'layout' => ($s['layout'] ?? '') === 'title' ? 'title' : 'content',
                'title' => clean_text($s['title'] ?? '', 300), 'subtitle' => clean_text($s['subtitle'] ?? '', 300),
                'body' => clean_text($s['body'] ?? '', 5000), 'image' => clean_image($s['image'] ?? '')];
    }
}

function sanitize_data($d): array {
    if (!is_array($d)) $d = [];
    $slides = array_map('sanitize_slide', array_slice(is_array($d['slides'] ?? null) ? array_values($d['slides']) : [], 0, 100));
    $seen = [];
    foreach ($slides as &$s) { if (isset($seen[$s['id']])) $s['id'] = new_id(); $seen[$s['id']] = true; }
    unset($s);
    $set = is_array($d['settings'] ?? null) ? $d['settings'] : [];
    $bl = array_slice(array_values(array_filter(array_map(fn($w) => trim(clean_text($w, 40)), is_array($set['blocklist'] ?? null) ? $set['blocklist'] : []))), 0, 200);
    return [
        'theme' => in_array($d['theme'] ?? '', THEMES, true) ? $d['theme'] : 'hell',
        'fontScale' => min(1.5, max(0.7, is_numeric($d['fontScale'] ?? null) ? (float) $d['fontScale'] : 1.0)),
        'settings' => ['allowNicknames' => !empty($set['allowNicknames']), 'profanityFilter' => ($set['profanityFilter'] ?? true) !== false, 'blocklist' => $bl],
        'slides' => $slides ?: [default_slide('text')],
    ];
}

function participant_slide(array $s): array {
    switch ($s['type']) {
        case 'wordcloud': return ['id' => $s['id'], 'type' => $s['type'], 'question' => $s['question'], 'maxEntries' => $s['maxEntries'], 'maxLength' => $s['maxLength']];
        case 'poll': return ['id' => $s['id'], 'type' => $s['type'], 'question' => $s['question'], 'multiple' => $s['multiple'],
            'options' => array_map(fn($o) => ['text' => $o['text'], 'image' => $o['image']], $s['options']), 'isQuiz' => count($s['correct']) > 0];
        case 'ranking': return ['id' => $s['id'], 'type' => $s['type'], 'question' => $s['question'], 'items' => $s['items']];
        case 'scale': return ['id' => $s['id'], 'type' => $s['type'], 'question' => $s['question'], 'statements' => $s['statements'],
            'min' => $s['min'], 'max' => $s['max'], 'minLabel' => $s['minLabel'], 'maxLabel' => $s['maxLabel']];
        case 'leaderboard': return ['id' => $s['id'], 'type' => $s['type'], 'title' => $s['title']];
        default: return ['id' => $s['id'], 'type' => 'text', 'title' => $s['title'], 'subtitle' => $s['subtitle']];
    }
}

function tpl(array $o): array { return array_merge(default_slide($o['type']), $o, ['id' => new_id()]); }
function opts(array $texts): array { return array_map(fn($t) => ['text' => $t, 'image' => ''], $texts); }

function templates(): array {
    return [
        'leer' => ['title' => 'Neue Präsentation', 'slides' => fn() => [tpl(['type' => 'text', 'layout' => 'title', 'title' => 'Neue Präsentation', 'subtitle' => ''])]],
        'stimmungsbarometer' => ['title' => 'Stimmungsbarometer', 'slides' => fn() => [
            tpl(['type' => 'text', 'layout' => 'title', 'title' => 'Stimmungsbarometer', 'subtitle' => 'Wie geht es euch heute?']),
            tpl(['type' => 'scale', 'question' => 'Wie fühlst du dich gerade?', 'statements' => ['Meine Stimmung heute', 'Meine Energie heute'], 'min' => 1, 'max' => 5, 'minLabel' => 'schlecht', 'maxLabel' => 'super']),
            tpl(['type' => 'wordcloud', 'question' => 'Beschreibe deine Stimmung mit einem Wort.', 'maxEntries' => 1, 'maxLength' => 20]),
        ]],
        'vorwissen' => ['title' => 'Vorwissen abfragen', 'slides' => fn() => [
            tpl(['type' => 'text', 'layout' => 'title', 'title' => 'Was wisst ihr schon?', 'subtitle' => 'Neues Thema']),
            tpl(['type' => 'wordcloud', 'question' => 'Was fällt dir zu diesem Thema ein?', 'maxEntries' => 3, 'maxLength' => 25]),
            tpl(['type' => 'scale', 'question' => 'Wie gut kennst du dich schon aus?', 'statements' => ['Mein Vorwissen zum Thema'], 'min' => 1, 'max' => 5, 'minLabel' => 'gar nicht', 'maxLabel' => 'sehr gut']),
            tpl(['type' => 'poll', 'question' => 'Hast du dich schon einmal mit dem Thema beschäftigt?', 'options' => opts(['Ja, in der Schule', 'Ja, in meiner Freizeit', 'Nein, noch nie']), 'multiple' => true, 'correct' => []]),
        ]],
        'exitticket' => ['title' => 'Exit-Ticket', 'slides' => fn() => [
            tpl(['type' => 'text', 'layout' => 'title', 'title' => 'Exit-Ticket', 'subtitle' => 'Was nehmt ihr aus der Stunde mit?']),
            tpl(['type' => 'scale', 'question' => 'Rückblick auf die Stunde', 'statements' => ['Ich habe das Thema verstanden.', 'Ich kann die Aufgaben allein lösen.'], 'min' => 1, 'max' => 5, 'minLabel' => 'stimmt nicht', 'maxLabel' => 'stimmt genau']),
            tpl(['type' => 'wordcloud', 'question' => 'Das wichtigste Wort der Stunde:', 'maxEntries' => 1, 'maxLength' => 25]),
            tpl(['type' => 'poll', 'question' => 'Was brauchst du als Nächstes?', 'options' => opts(['Mehr Übungsaufgaben', 'Noch eine Erklärung', 'Ich bin bereit für Neues']), 'multiple' => false, 'correct' => []]),
        ]],
        'quiz' => ['title' => 'Quiz', 'slides' => fn() => [
            tpl(['type' => 'text', 'layout' => 'title', 'title' => 'Quiz', 'subtitle' => 'Wer weiß am meisten?']),
            tpl(['type' => 'poll', 'question' => 'Frage 1: Was ist die Hauptstadt von Bayern?', 'options' => opts(['Nürnberg', 'München', 'Augsburg', 'Regensburg']), 'multiple' => false, 'correct' => [1]]),
            tpl(['type' => 'poll', 'question' => 'Frage 2: Welche Zahlen sind Primzahlen?', 'options' => opts(['2', '9', '13', '21']), 'multiple' => true, 'correct' => [0, 2]]),
            tpl(['type' => 'leaderboard', 'title' => 'Bestenliste']),
        ]],
    ];
}

function template_data(?string $key): array {
    $all = templates();
    $t = $all[$key ?? ''] ?? $all['leer'];
    return ['title' => $t['title'], 'data' => sanitize_data([
        'theme' => $key === 'quiz' ? 'dunkel' : 'hell',
        'settings' => ['allowNicknames' => $key === 'quiz', 'profanityFilter' => true],
        'slides' => ($t['slides'])(),
    ])];
}
