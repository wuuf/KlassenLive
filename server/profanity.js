// Einfacher Schimpfwortfilter (Deutsch/Englisch) für Wordcloud-Begriffe und Spitznamen.
// Normalisiert Leetspeak, Umlaute und Buchstabenwiederholungen, damit "Sch31ßeee" erkannt wird.
// Lehrkräfte können pro Präsentation zusätzliche Begriffe sperren.

// Begriffe, die auch als Wortbestandteil gesperrt werden (z. B. "arschloch" in "riesenarschloch").
const CONTAINS = [
  // Deutsch
  'arschloch', 'arschgesicht', 'arschkriecher', 'scheiss', 'scheis', 'scheise', 'kacke', 'kackbratze',
  'fick', 'ficken', 'ficker', 'gefickt', 'wichser', 'wixer', 'wichse', 'hurensohn', 'hure', 'nutte',
  'schlampe', 'fotze', 'votze', 'missgeburt', 'mistgeburt', 'spast', 'spasti', 'behindi',
  'schwuchtel', 'tunte', 'kanake', 'neger', 'nigger', 'nigga', 'zigeuner', 'judensau', 'heilhitler',
  'siegheil', 'nazischwein', 'pimmel', 'penner', 'pisser', 'drecksau', 'dreckssau', 'sau', 'schwanzlutscher',
  'muschi', 'titten', 'bumsen', 'vollidiot', 'idiot', 'trottel',   'hackfresse', 'missgestalt', 'bastard', 'flittchen', 'kotzbrocken', 'verpiss',
  'halts maul', 'haltsmaul', 'mistkerl', 'dummkopf', 'hohlkopf', 'spacko',   // Englisch
  'fuck', 'fucker', 'fucking', 'motherfucker', 'shit', 'bullshit', 'bitch', 'cunt',   'pussy', 'asshole', 'arsehole', 'bastard', 'whore', 'slut', 'retard', 'faggot', 'fag', 'wanker',
  'twat', 'prick', 'dickhead', 'jerkoff', 'blowjob', 'porn', 'porno', 'kys', 'killyourself',
];

// Kurze oder mehrdeutige Begriffe, die nur als ganzes Wort gesperrt werden.
const EXACT = [
  'arsch', 'ass', 'kack', 'mist', 'dumm', 'doof', 'blod', 'bloed', 'sex', 'puff', 'tit', 'tits', 'hoe',
  'wtf', 'stfu', 'mongo', 'opfer', 'ochse', 'lappen', 'depp', 'fresse', 'schwanz', 'cock', 'fu', 'fy', 'ficki', 'loser', 'dummi', 'noob', 'opfa',
];

// Wörter, die gesperrte Bestandteile enthalten, aber harmlos sind.
const ALLOW = [
  'sauber', 'sauerstoff', 'sauer', 'saurier', 'dinosaurier', 'saustall', 'blasenschwaeche', 'seifenblasen',
  'seifenblase', 'blasen', 'opferbereitschaft', 'opfergabe', 'klassik', 'passen', 'masse', 'kasse',
  'schwanzflosse', 'pinguinschwanz', 'lappland', 'waschlappen', 'scunthorpe', 'cocktail', 'dickens',
  'shitake', 'shiitake', 'ochsenschwanz', 'mistel', 'mistral', 'mister', 'ministerium', 'misteln',
  'penne', 'bastardschwert', 'hackfleisch', 'assistent', 'assistenz', 'klasse', 'grasshopper', 'bass',
  'pass', 'sauna', 'saum', 'saugen', 'idiotensicher', 'depesche', 'deppen', 'fresken',
];

const LEET = { '0': 'o', '1': 'i', '!': 'i', '3': 'e', '4': 'a', '@': 'a', '5': 's', '$': 's', '7': 't', '8': 'b', '9': 'g', '€': 'e' };

export function normalize(word) {
  let s = String(word).toLowerCase();
  s = s.replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss');
  s = s.normalize('NFD').replace(/[̀-ͯ]/g, '');
  s = s.replace(/[0134@57!$89€]/g, (c) => LEET[c] || c);
  s = s.replace(/[^a-z]/g, '');
  return s;
}

const collapse = (s) => s.replace(/(.)\1+/g, '$1');

const prep = (list) => [...new Set(list.map((w) => normalize(w)).filter(Boolean))];
const CONTAINS_N = prep(CONTAINS);
const CONTAINS_C = CONTAINS_N.map(collapse);
const EXACT_N = new Set([...prep(EXACT), ...CONTAINS_N]);
const EXACT_C = new Set([...EXACT_N].map(collapse));
const ALLOW_N = new Set(prep(ALLOW));

/**
 * @param {string} text  Eingabe (ein Begriff oder kurze Phrase)
 * @param {string[]} extra zusätzliche, von der Lehrkraft gesperrte Begriffe
 * @returns {boolean} true, wenn der Begriff blockiert werden soll
 */
export function isProfane(text, extra = []) {
  const parts = String(text).split(/[\s\-_.,;:/+]+/).filter(Boolean);
  const whole = normalize(text);
  const candidates = [...new Set([whole, ...parts.map(normalize)])].filter(Boolean);
  const extraN = extra.map(normalize).filter((w) => w.length >= 2);
  for (const w of candidates) {
    if (ALLOW_N.has(w)) continue;
    const c = collapse(w);
    if (EXACT_N.has(w) || EXACT_C.has(c)) return true;
    for (let i = 0; i < CONTAINS_N.length; i++) {
      const bad = CONTAINS_N[i];
      if (bad.length < 4) continue; // kurze Begriffe nur exakt
      if (w.includes(bad) || c.includes(CONTAINS_C[i])) return true;
    }
    for (const e of extraN) if (w.includes(e) || c.includes(collapse(e))) return true;
  }
  return false;
}

/** Nur die von der Lehrkraft gesperrten Begriffe prüfen (auch wenn der Standardfilter aus ist). */
export function matchesBlocklist(text, extra = []) {
  const w = normalize(text);
  return extra.map(normalize).some((e) => e.length >= 2 && w.includes(e));
}
