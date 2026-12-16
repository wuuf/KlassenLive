// Folienmodell: Standardwerte, Validierung, Vorlagen und die gefilterte Schüleransicht.
import { newId, clampInt, cleanText } from './util.js';

export const SLIDE_TYPES = ['text', 'wordcloud', 'poll', 'ranking', 'scale', 'leaderboard'];
export const INTERACTIVE = new Set(['wordcloud', 'poll', 'ranking', 'scale']);
export const THEMES = ['hell', 'dunkel', 'tafel', 'kontrast', 'sand'];
const MAX_IMAGE = 2_000_000; // Zeichen der Data-URL (~1,5 MB Bild)

const cleanImage = (v) =>
  typeof v === 'string' && /^data:image\/(png|jpe?g|gif|webp|svg\+xml);base64,/.test(v) && v.length <= MAX_IMAGE ? v : '';

export function defaultSlide(type) {
  const id = newId();
  switch (type) {
    case 'wordcloud':
      return { id, type, question: 'Was fällt dir zum Thema ein?', maxEntries: 3, maxLength: 25 };
    case 'poll':
      return {
        id, type, question: 'Welche Antwort stimmt?', multiple: false, chart: 'bar', correct: [],
        options: [{ text: 'Antwort A', image: '' }, { text: 'Antwort B', image: '' }, { text: 'Antwort C', image: '' }],
      };
    case 'ranking':
      return { id, type, question: 'Bringe in deine Reihenfolge:', items: ['Punkt 1', 'Punkt 2', 'Punkt 3'] };
    case 'scale':
      return {
        id, type, question: 'Wie sehr stimmst du zu?', statements: ['Ich habe das Thema verstanden.'],
        min: 1, max: 5, minLabel: 'Stimme gar nicht zu', maxLabel: 'Stimme voll zu',
      };
    case 'leaderboard':
      return { id, type, title: 'Bestenliste' };
    default:
      return { id, type: 'text', layout: 'content', title: 'Neue Folie', subtitle: '', body: '', image: '' };
  }
}

export function sanitizeSlide(s) {
  const type = SLIDE_TYPES.includes(s?.type) ? s.type : 'text';
  const id = typeof s?.id === 'string' && /^[\w-]{6,64}$/.test(s.id) ? s.id : newId();
  switch (type) {
    case 'wordcloud':
      return {
        id, type, question: cleanText(s.question, 300),
        maxEntries: clampInt(s.maxEntries, 1, 5, 3), maxLength: clampInt(s.maxLength, 3, 60, 25),
      };
    case 'poll': {
      let options = Array.isArray(s.options) ? s.options.slice(0, 8) : [];
      options = options.map((o) => ({ text: cleanText(o?.text, 200), image: cleanImage(o?.image) }));
      while (options.length < 2) options.push({ text: `Antwort ${options.length + 1}`, image: '' });
      const correct = Array.isArray(s.correct)
        ? [...new Set(s.correct.map(Number).filter((i) => Number.isInteger(i) && i >= 0 && i < options.length))]
        : [];
      return {
        id, type, question: cleanText(s.question, 300), options, multiple: Boolean(s.multiple),
        correct: s.multiple ? correct : correct.slice(0, 1), chart: s.chart === 'pie' ? 'pie' : 'bar',
      };
    }
    case 'ranking': {
      let items = Array.isArray(s.items) ? s.items.slice(0, 6).map((t) => cleanText(t, 120)) : [];
      while (items.length < 2) items.push(`Punkt ${items.length + 1}`);
      return { id, type, question: cleanText(s.question, 300), items };
    }
    case 'scale': {
      let statements = Array.isArray(s.statements) ? s.statements.slice(0, 5).map((t) => cleanText(t, 200)) : [];
      if (!statements.length) statements = ['Aussage'];
      const min = clampInt(s.min, 0, 1, 1);
      const max = clampInt(s.max, min + 2, 10, 5);
      return {
        id, type, question: cleanText(s.question, 300), statements, min, max,
        minLabel: cleanText(s.minLabel, 60), maxLabel: cleanText(s.maxLabel, 60),
      };
    }
    case 'leaderboard':
      return { id, type, title: cleanText(s.title, 200) || 'Bestenliste' };
    default:
      return {
        id, type: 'text', layout: s.layout === 'title' ? 'title' : 'content',
        title: cleanText(s.title, 300), subtitle: cleanText(s.subtitle, 300), body: cleanText(s.body, 5000),
        image: cleanImage(s.image),
      };
  }
}

export function sanitizeData(d) {
  const slides = (Array.isArray(d?.slides) ? d.slides : []).slice(0, 100).map(sanitizeSlide);
  const seen = new Set();
  for (const s of slides) {
    if (seen.has(s.id)) s.id = newId();
    seen.add(s.id);
  }
  return {
    theme: THEMES.includes(d?.theme) ? d.theme : 'hell',
    fontScale: Math.min(1.5, Math.max(0.7, Number(d?.fontScale) || 1)),
    settings: {
      allowNicknames: Boolean(d?.settings?.allowNicknames),
      profanityFilter: d?.settings?.profanityFilter !== false,
      blocklist: (Array.isArray(d?.settings?.blocklist) ? d.settings.blocklist : [])
        .map((w) => cleanText(w, 40).trim())
        .filter(Boolean)
        .slice(0, 200),
    },
    slides: slides.length ? slides : [defaultSlide('text')],
  };
}

/** Was Schüler:innen von einer Folie sehen dürfen (keine Lösungen, keine großen Bilder). */
export function participantSlide(s) {
  if (!s) return null;
  switch (s.type) {
    case 'wordcloud':
      return { id: s.id, type: s.type, question: s.question, maxEntries: s.maxEntries, maxLength: s.maxLength };
    case 'poll':
      return {
        id: s.id, type: s.type, question: s.question, multiple: s.multiple,
        options: s.options.map((o) => ({ text: o.text, image: o.image })), isQuiz: s.correct.length > 0,
      };
    case 'ranking':
      return { id: s.id, type: s.type, question: s.question, items: s.items };
    case 'scale':
      return {
        id: s.id, type: s.type, question: s.question, statements: s.statements,
        min: s.min, max: s.max, minLabel: s.minLabel, maxLabel: s.maxLabel,
      };
    case 'leaderboard':
      return { id: s.id, type: s.type, title: s.title };
    default:
      return { id: s.id, type: 'text', title: s.title, subtitle: s.subtitle };
  }
}

const T = (o) => ({ ...defaultSlide(o.type), ...o, id: newId() });

export const TEMPLATES = {
  leer: { title: 'Neue Präsentation', slides: () => [T({ type: 'text', layout: 'title', title: 'Neue Präsentation', subtitle: '' })] },
  stimmungsbarometer: {
    title: 'Stimmungsbarometer',
    slides: () => [
      T({ type: 'text', layout: 'title', title: 'Stimmungsbarometer', subtitle: 'Wie geht es euch heute?' }),
      T({ type: 'scale', question: 'Wie fühlst du dich gerade?', statements: ['Meine Stimmung heute', 'Meine Energie heute'], min: 1, max: 5, minLabel: 'schlecht', maxLabel: 'super' }),
      T({ type: 'wordcloud', question: 'Beschreibe deine Stimmung mit einem Wort.', maxEntries: 1, maxLength: 20 }),
    ],
  },
  vorwissen: {
    title: 'Vorwissen abfragen',
    slides: () => [
      T({ type: 'text', layout: 'title', title: 'Was wisst ihr schon?', subtitle: 'Neues Thema' }),
      T({ type: 'wordcloud', question: 'Was fällt dir zu diesem Thema ein?', maxEntries: 3, maxLength: 25 }),
      T({ type: 'scale', question: 'Wie gut kennst du dich schon aus?', statements: ['Mein Vorwissen zum Thema'], min: 1, max: 5, minLabel: 'gar nicht', maxLabel: 'sehr gut' }),
      T({ type: 'poll', question: 'Hast du dich schon einmal mit dem Thema beschäftigt?', options: [{ text: 'Ja, in der Schule', image: '' }, { text: 'Ja, in meiner Freizeit', image: '' }, { text: 'Nein, noch nie', image: '' }], multiple: true, correct: [] }),
    ],
  },
  exitticket: {
    title: 'Exit-Ticket',
    slides: () => [
      T({ type: 'text', layout: 'title', title: 'Exit-Ticket', subtitle: 'Was nehmt ihr aus der Stunde mit?' }),
      T({ type: 'scale', question: 'Rückblick auf die Stunde', statements: ['Ich habe das Thema verstanden.', 'Ich kann die Aufgaben allein lösen.'], min: 1, max: 5, minLabel: 'stimmt nicht', maxLabel: 'stimmt genau' }),
      T({ type: 'wordcloud', question: 'Das wichtigste Wort der Stunde:', maxEntries: 1, maxLength: 25 }),
      T({ type: 'poll', question: 'Was brauchst du als Nächstes?', options: [{ text: 'Mehr Übungsaufgaben', image: '' }, { text: 'Noch eine Erklärung', image: '' }, { text: 'Ich bin bereit für Neues', image: '' }], multiple: false, correct: [] }),
    ],
  },
  quiz: {
    title: 'Quiz',
    slides: () => [
      T({ type: 'text', layout: 'title', title: 'Quiz', subtitle: 'Wer weiß am meisten?' }),
      T({ type: 'poll', question: 'Frage 1: Was ist die Hauptstadt von Bayern?', options: [{ text: 'Nürnberg', image: '' }, { text: 'München', image: '' }, { text: 'Augsburg', image: '' }, { text: 'Regensburg', image: '' }], multiple: false, correct: [1] }),
      T({ type: 'poll', question: 'Frage 2: Welche Zahlen sind Primzahlen?', options: [{ text: '2', image: '' }, { text: '9', image: '' }, { text: '13', image: '' }, { text: '21', image: '' }], multiple: true, correct: [0, 2] }),
      T({ type: 'leaderboard', title: 'Bestenliste' }),
    ],
  },
};

export function templateData(key) {
  const t = TEMPLATES[key] || TEMPLATES.leer;
  return {
    title: t.title,
    data: sanitizeData({
      theme: key === 'quiz' ? 'dunkel' : 'hell',
      settings: { allowNicknames: key === 'quiz', profanityFilter: true },
      slides: t.slides(),
    }),
  };
}
