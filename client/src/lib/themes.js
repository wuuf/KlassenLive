export const THEMES = {
  hell: {
    name: 'Hell', bg: '#ffffff', fg: '#111827', accent: '#1d4ed8', muted: '#4b5563', surface: '#eef2f7',
    palette: ['#1d4ed8', '#dc2626', '#059669', '#d97706', '#7c3aed', '#db2777', '#0891b2', '#4b5563'],
  },
  dunkel: {
    name: 'Dunkel', bg: '#0f172a', fg: '#f8fafc', accent: '#facc15', muted: '#cbd5e1', surface: '#1e293b',
    palette: ['#facc15', '#38bdf8', '#4ade80', '#f472b6', '#fb923c', '#a78bfa', '#2dd4bf', '#e2e8f0'],
  },
  tafel: {
    name: 'Tafel', bg: '#1f3d2b', fg: '#f5f5f0', accent: '#fde68a', muted: '#d6dccd', surface: '#2c5139',
    palette: ['#fde68a', '#ffffff', '#93c5fd', '#fca5a5', '#86efac', '#f9a8d4', '#fdba74', '#c4b5fd'],
  },
  kontrast: {
    name: 'Hoher Kontrast', bg: '#000000', fg: '#ffffff', accent: '#ffff00', muted: '#e5e5e5', surface: '#1c1c1c',
    palette: ['#ffff00', '#00ffff', '#ff66ff', '#66ff66', '#ff9933', '#ffffff', '#99ccff', '#ff6666'],
  },
  sand: {
    name: 'Sand', bg: '#fbf7ef', fg: '#292524', accent: '#b45309', muted: '#57534e', surface: '#efe6d3',
    palette: ['#b45309', '#0f766e', '#9f1239', '#1e40af', '#4d7c0f', '#7e22ce', '#c2410c', '#44403c'],
  },
};

export const getTheme = (id) => THEMES[id] || THEMES.hell;

export const FONT_SCALES = [
  { value: 0.85, label: 'Klein' },
  { value: 1, label: 'Normal' },
  { value: 1.15, label: 'Groß' },
  { value: 1.3, label: 'Sehr groß' },
];

export const SLIDE_TYPES = {
  text: { label: 'Text / Titel', icon: '📝', interactive: false },
  wordcloud: { label: 'Wortwolke', icon: '☁️', interactive: true },
  poll: { label: 'Abstimmung', icon: '📊', interactive: true },
  ranking: { label: 'Ranking', icon: '🏆', interactive: true },
  scale: { label: 'Skala', icon: '🎚️', interactive: true },
  leaderboard: { label: 'Bestenliste', icon: '🥇', interactive: false },
};
