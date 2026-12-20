<?php
// Schimpfwortfilter (Deutsch/Englisch), identisch zur Node-Variante (server/profanity.js).
declare(strict_types=1);

const PROF_CONTAINS = ['arschloch', 'arschgesicht', 'arschkriecher', 'scheiss', 'scheis', 'scheise', 'kacke', 'kackbratze', 'fick', 'ficken', 'ficker', 'gefickt', 'wichser', 'wixer', 'wichse', 'hurensohn', 'hure', 'nutte', 'schlampe', 'fotze', 'votze', 'missgeburt', 'mistgeburt', 'spast', 'spasti', 'behindi', 'schwuchtel', 'tunte', 'kanake', 'neger', 'nigger', 'nigga', 'zigeuner', 'judensau', 'heilhitler', 'siegheil', 'nazischwein', 'pimmel', 'penner', 'pisser', 'drecksau', 'dreckssau', 'sau', 'schwanzlutscher', 'muschi', 'titten', 'bumsen', 'vollidiot', 'idiot', 'trottel', 'hackfresse', 'missgestalt', 'bastard', 'flittchen', 'kotzbrocken', 'verpiss', 'halts maul', 'haltsmaul', 'mistkerl', 'dummkopf', 'hohlkopf', 'spacko', 'fuck', 'fucker', 'fucking', 'motherfucker', 'shit', 'bullshit', 'bitch', 'cunt', 'pussy', 'asshole', 'arsehole', 'bastard', 'whore', 'slut', 'retard', 'faggot', 'fag', 'wanker', 'twat', 'prick', 'dickhead', 'jerkoff', 'blowjob', 'porn', 'porno', 'kys', 'killyourself'];
const PROF_EXACT = ['arsch', 'ass', 'kack', 'mist', 'dumm', 'doof', 'blod', 'bloed', 'sex', 'puff', 'tit', 'tits', 'hoe', 'wtf', 'stfu', 'mongo', 'opfer', 'ochse', 'lappen', 'depp', 'fresse', 'schwanz', 'cock', 'fu', 'fy', 'ficki', 'loser', 'dummi', 'noob', 'opfa'];
const PROF_ALLOW = ['sauber', 'sauerstoff', 'sauer', 'saurier', 'dinosaurier', 'saustall', 'blasenschwaeche', 'seifenblasen', 'seifenblase', 'blasen', 'opferbereitschaft', 'opfergabe', 'klassik', 'passen', 'masse', 'kasse', 'schwanzflosse', 'pinguinschwanz', 'lappland', 'waschlappen', 'scunthorpe', 'cocktail', 'dickens', 'shitake', 'shiitake', 'ochsenschwanz', 'mistel', 'mistral', 'mister', 'ministerium', 'misteln', 'penne', 'bastardschwert', 'hackfleisch', 'assistent', 'assistenz', 'klasse', 'grasshopper', 'bass', 'pass', 'sauna', 'saum', 'saugen', 'idiotensicher', 'depesche', 'deppen', 'fresken'];

function prof_normalize(string $w): string {
    $s = mb_strtolower($w, 'UTF-8');
    $s = strtr($s, ['ä' => 'ae', 'ö' => 'oe', 'ü' => 'ue', 'ß' => 'ss']);
    if (class_exists('Normalizer')) {
        $s = Normalizer::normalize($s, Normalizer::FORM_D) ?: $s;
        $s = preg_replace('/\p{Mn}+/u', '', $s) ?? $s;
    } else {
        $s = strtr($s, ['á'=>'a','à'=>'a','â'=>'a','é'=>'e','è'=>'e','ê'=>'e','ë'=>'e','í'=>'i','ì'=>'i','î'=>'i','ï'=>'i','ó'=>'o','ò'=>'o','ô'=>'o','ú'=>'u','ù'=>'u','û'=>'u','ç'=>'c','ñ'=>'n']);
    }
    $s = strtr($s, ['0' => 'o', '1' => 'i', '!' => 'i', '3' => 'e', '4' => 'a', '@' => 'a', '5' => 's', '$' => 's', '7' => 't', '8' => 'b', '9' => 'g', '€' => 'e']);
    return preg_replace('/[^a-z]/', '', $s) ?? '';
}

function prof_collapse(string $s): string { return preg_replace('/(.)\1+/', '$1', $s) ?? $s; }

function prof_lists(): array {
    static $l = null;
    if ($l) return $l;
    $prep = fn(array $a) => array_values(array_unique(array_filter(array_map('prof_normalize', $a))));
    $contains = $prep(PROF_CONTAINS);
    $exact = array_unique(array_merge($prep(PROF_EXACT), $contains));
    $l = [
        'contains' => $contains,
        'containsC' => array_map('prof_collapse', $contains),
        'exact' => array_flip($exact),
        'exactC' => array_flip(array_map('prof_collapse', $exact)),
        'allow' => array_flip($prep(PROF_ALLOW)),
    ];
    return $l;
}

function is_profane(string $text, array $extra = []): bool {
    $L = prof_lists();
    $parts = preg_split('/[\s\-_.,;:\/+]+/u', $text, -1, PREG_SPLIT_NO_EMPTY) ?: [];
    $cands = array_unique(array_filter(array_merge([prof_normalize($text)], array_map('prof_normalize', $parts))));
    $extraN = array_filter(array_map('prof_normalize', $extra), fn($w) => strlen($w) >= 2);
    foreach ($cands as $w) {
        if (isset($L['allow'][$w])) continue;
        $c = prof_collapse($w);
        if (isset($L['exact'][$w]) || isset($L['exactC'][$c])) return true;
        foreach ($L['contains'] as $i => $bad) {
            if (strlen($bad) < 4) continue;
            if (str_contains($w, $bad) || str_contains($c, $L['containsC'][$i])) return true;
        }
        foreach ($extraN as $e) if (str_contains($w, $e) || str_contains($c, prof_collapse($e))) return true;
    }
    return false;
}

function matches_blocklist(string $text, array $extra = []): bool {
    $w = prof_normalize($text);
    foreach ($extra as $e) { $e = prof_normalize($e); if (strlen($e) >= 2 && str_contains($w, $e)) return true; }
    return false;
}
