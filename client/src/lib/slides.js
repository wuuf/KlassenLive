import { newSlideId } from './api.js';

export function defaultSlide(type) {
  const id = newSlideId();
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

export const slideLabel = (s) => s.title || s.question || '(ohne Titel)';

/** Bild verkleinern und als Data-URL zurückgeben (max. 1600 px, JPEG bzw. PNG bei Transparenz). compact: immer JPEG auf weißem Grund. */
export function fileToDataUrl(file, maxSize = 1600, compact = false) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) return reject(new Error('Bitte eine Bilddatei wählen.'));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Datei konnte nicht gelesen werden.'));
    reader.onload = () => {
      if (file.type === 'image/svg+xml' || file.type === 'image/gif') {
        if (reader.result.length > 1_900_000) return reject(new Error('Das Bild ist zu groß (max. ca. 1,4 MB).'));
        return resolve(reader.result);
      }
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * scale);
        c.height = Math.round(img.height * scale);
        const ctx = c.getContext('2d');
        if (compact) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, c.width, c.height);
        }
        ctx.drawImage(img, 0, 0, c.width, c.height);
        const png = file.type === 'image/png' && !compact;
        let url = c.toDataURL(png ? 'image/png' : 'image/jpeg', 0.85);
        if (url.length > 1_900_000) url = c.toDataURL('image/jpeg', 0.8);
        if (url.length > 1_900_000) return reject(new Error('Das Bild ist zu groß.'));
        resolve(url);
      };
      img.onerror = () => reject(new Error('Bild konnte nicht geladen werden.'));
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
