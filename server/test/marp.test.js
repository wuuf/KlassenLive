// Tests für den Marp-Import (client/src/lib/marp.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMarp, buildSlides, findImage } from '../../client/src/lib/marp.js';

const one = (md) => parseMarp(`---\nmarp: true\n---\n${md}`).slides[0];

test('Kopfdaten, Folientrenner, Titelfolie, Notizen', () => {
  const d = parseMarp(`---
marp: true
title: "Bruchrechnung 6b"
theme: gaia
class:
  - lead
  - invert
style: |
  section { color: red }
---

# Brüche
## Klasse 6b

<!-- Hier kurz begrüßen -->

---

<!-- class: normal -->

# Thema
Text

***

Unterstrichen
---

- a
`);
  assert.equal(d.title, 'Bruchrechnung 6b');
  assert.equal(d.theme, 'dunkel');
  assert.equal(d.notes, 1);
  assert.deepEqual(d.slides.map((s) => [s.layout, s.title, s.subtitle, s.body]), [
    ['title', 'Brüche', 'Klasse 6b', ''],
    ['content', 'Thema', '', 'Text'],
    ['content', 'Unterstrichen', '', '- a'],
  ]);
});

test('Trenner in Code und Kommentaren teilt nicht, headingDivider teilt', () => {
  const d = parseMarp('<!-- headingDivider: 2 -->\n# A\n\n```yaml\n---\n# kein Titel\n$x\n```\n\n<!--\nNotiz\n---\nmehr\n-->\n## B\n### C\n\n## D');
  assert.deepEqual(d.slides.map((s) => s.title), ['A', 'B', 'D']);
  assert.equal(d.slides[0].body, '```\n---\n# kein Titel\n$x\n```');
  assert.equal(d.slides[1].subtitle, 'C');
});

test('Einfaches Markdown ohne Trenner wird an Überschriften geteilt', () => {
  assert.equal(parseMarp('# A\n\ntext\n\n## B\n\n- x\n\n## C\n\ny').slides.length, 3);
});

test('Listen, Hervorhebungen, Tabellen, Zitate', () => {
  const s = one(`# **Wichtig:** _Listen_ in \`C#\`

* eins

* __zwei__
  weiter
    + innen
1) x

Schüler*innen und Lehrer*innen, snake_case_name, _kursiv_

### Mehr

a | b
--- | ---
$|x|$ | 2

> Zitat`);
  assert.equal(s.title, 'Wichtig: Listen in C#');
  assert.equal(s.body, `- eins
- **zwei**
    weiter
    - innen
1) x

Schüler*innen und Lehrer*innen, snake_case_name, *kursiv*

### Mehr

| a | b |
| --- | --- |
| $\\vert x\\vert $ | 2 |

> Zitat`);
});

test('Formeln, Dollarbeträge, HTML', () => {
  const s = one(`# Satz $a_1*b_1$

$$
\\frac{a}{b}
= c
$$

Es gilt $a<b$ und $c>d$, _aber_ H<sub>2</sub>O kostet 5 $ oder 10 $.<br>Neu &amp; <span class="x">gut</span> \\*kein Stern\\*`);
  assert.equal(s.title, 'Satz $a_1*b_1$');
  assert.equal(s.body, `$$\\frac{a}{b} = c$$

Es gilt $a<b$ und $c>d$, *aber* H₂O kostet 5 \\$ oder 10 \\$.
Neu & gut \\*kein Stern\\*`);
});

test('Links: nur http(s) und mailto', () => {
  assert.equal(one('# T\n\n[a](https://x.de/b "t") [b](javascript:alert) <https://y.de>').body, '[a](https://x.de/b) b [https://y.de](https://y.de)');
});

test('Bilder: Quellen, Zuordnung und Folgefolien', () => {
  const d = parseMarp('---\nmarp: true\n---\n# T\n![bg right:40%](img/a%20b.png)\n![w:200](<../ü.jpg> "Titel")\n<img src="c.svg" width="3">\n![](https://x.de/r.png)\n\n---\n\n![bg](nur.png)');
  assert.deepEqual(d.slides[0].images, ['img/a%20b.png', '../ü.jpg', 'c.svg', 'https://x.de/r.png']);
  const files = ['kurs/deck/img/A b.png', 'kurs/ü.jpg'.normalize('NFD'), 'kurs/x/c.svg', 'kurs/deck/c.svg'].map((path) => ({ path }));
  const hit = (src) => findImage(src, files, 'kurs/deck/folien.md')?.path;
  assert.equal(hit('img/a%20b.png'), files[0].path);
  assert.equal(hit('../ü.jpg'), files[1].path);
  assert.equal(hit('./c.svg'), 'kurs/deck/c.svg');
  assert.equal(hit('https://x.de/c.svg'), undefined);
  assert.equal(findImage('bilder/c.svg', [{ path: 'c.svg' }], 'folien.md').path, 'c.svg');
  let n = 0;
  const slides = buildSlides(d, (src) => (src.startsWith('http') ? '' : `url:${src}`), () => `id${n++}`);
  assert.deepEqual(slides.map((s) => [s.title, s.image]), [['T', 'url:img/a%20b.png'], ['T', 'url:../ü.jpg'], ['T', 'url:c.svg'], ['', 'url:nur.png']]);
  assert.equal(slides[3].layout, 'content');
});
