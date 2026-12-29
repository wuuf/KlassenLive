import { getTheme } from '../lib/themes.js';
import RichText, { MathText } from './RichText.jsx';
import WordCloud from './WordCloud.jsx';
import { PollBars, PollPie, RankingBars, ScaleChart, Leaderboard } from './Charts.jsx';

const FONT = '"Inter", "Segoe UI", system-ui, -apple-system, Roboto, Arial, sans-serif';

/**
 * Eine Folie im Format 16:9. Alle Größen skalieren mit der Breite (Container Queries),
 * daher identisch im Editor, auf dem Beamer und im PDF.
 * mode: 'present' | 'edit' | 'thumb' | 'print'
 */
export default function SlideView({ slide, themeId, fontScale = 1, result, state, leaderboard, onRemoveWord, mode = 'present', footer }) {
  const theme = getTheme(themeId);
  if (!slide) return null;
  const hidden = state?.hidden && mode === 'present';
  const respondents = result?.respondents ?? null;
  const interactive = ['wordcloud', 'poll', 'ranking', 'scale'].includes(slide.type);

  return (
    <div className="slide-frame" style={{ containerType: 'inline-size', width: '100%', aspectRatio: '16 / 9', position: 'relative', overflow: 'hidden', background: theme.bg, color: theme.fg, fontFamily: FONT, borderRadius: mode === 'thumb' ? 6 : mode === 'print' ? 0 : 12 }}>
      <div style={{ position: 'absolute', inset: 0, padding: '4cqw 5cqw', display: 'flex', flexDirection: 'column', fontSize: `${2.2 * fontScale}cqw`, lineHeight: 1.35 }}>
        {slide.type === 'text' && <TextSlide slide={slide} theme={theme} fontScale={fontScale} />}

        {interactive && (
          <>
            <h2 style={{ margin: 0, fontSize: `${3.6 * fontScale}cqw`, fontWeight: 800, lineHeight: 1.15, letterSpacing: '-0.01em' }}>
              {slide.question || <span style={{ opacity: 0.4 }}>Frage eingeben …</span>}
            </h2>
            <div style={{ flex: 1, minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', marginTop: '2cqw', position: 'relative' }}>
              {hidden ? (
                <HiddenResults theme={theme} respondents={respondents} />
              ) : (
                <ResultView slide={slide} result={result} theme={theme} revealed={state?.revealed} onRemoveWord={onRemoveWord} />
              )}
            </div>
          </>
        )}

        {slide.type === 'leaderboard' && (
          <>
            <h2 style={{ margin: 0, fontSize: `${3.8 * fontScale}cqw`, fontWeight: 800, textAlign: 'center' }}>{slide.title || 'Bestenliste'}</h2>
            <div style={{ flex: 1, minHeight: 0, display: 'flex', alignItems: 'center', marginTop: '2cqw', overflow: 'hidden' }}>
              {mode === 'edit' || mode === 'thumb' ? (
                <Leaderboard theme={theme} list={[{ nick: 'Schlauer Fuchs', score: 290 }, { nick: 'Flinker Otter', score: 245 }, { nick: 'Mutiger Adler', score: 130 }]} />
              ) : (
                <Leaderboard theme={theme} list={leaderboard} />
              )}
            </div>
          </>
        )}
      </div>

      {interactive && (mode === 'present' || mode === 'print') && respondents !== null && (
        <div style={{ position: 'absolute', right: '2cqw', bottom: '1.5cqw', fontSize: '1.5cqw', color: theme.muted, display: 'flex', gap: '1.5cqw', alignItems: 'center' }}>
          {state?.locked && <span style={{ fontWeight: 700 }}>🔒 Abstimmung geschlossen</span>}
          <span>👥 {respondents} {respondents === 1 ? 'Antwort' : 'Antworten'}</span>
        </div>
      )}
      {footer}
    </div>
  );
}

function TextSlide({ slide, theme, fontScale }) {
  if (slide.layout === 'title') {
    return (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', textAlign: 'center', gap: '2cqw' }}>
        {slide.image && <img src={slide.image} alt="" style={{ maxHeight: '32cqw', maxWidth: '70%', objectFit: 'contain', borderRadius: '1cqw' }} />}
        <h1 style={{ margin: 0, fontSize: `${5.6 * fontScale}cqw`, fontWeight: 800, lineHeight: 1.1, letterSpacing: '-0.02em' }}><MathText text={slide.title} /></h1>
        {slide.subtitle && <p style={{ margin: 0, fontSize: `${2.8 * fontScale}cqw`, color: theme.muted }}><MathText text={slide.subtitle} /></p>}
        <div style={{ width: '8cqw', height: '0.6cqw', background: theme.accent, borderRadius: 99 }} />
        {slide.body && <RichText text={slide.body} style={{ fontSize: `${2.2 * fontScale}cqw`, maxWidth: '80%' }} />}
      </div>
    );
  }
  return (
    <>
      <h1 style={{ margin: 0, fontSize: `${4 * fontScale}cqw`, fontWeight: 800, lineHeight: 1.15, letterSpacing: '-0.01em' }}><MathText text={slide.title} /></h1>
      {slide.subtitle && <p style={{ margin: '0.6cqw 0 0', fontSize: `${2.4 * fontScale}cqw`, color: theme.muted }}><MathText text={slide.subtitle} /></p>}
      {(slide.title || slide.subtitle) && <div style={{ width: '6cqw', height: '0.5cqw', background: theme.accent, borderRadius: 99, margin: '1.6cqw 0 2cqw' }} />}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', gap: '3cqw' }}>
        {slide.body && <RichText text={slide.body} style={{ flex: 1, fontSize: `${2.4 * fontScale}cqw`, overflow: 'hidden' }} />}
        {slide.image && (
          <div style={{ flex: slide.body ? '0 0 42%' : 1, display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 0 }}>
            <img src={slide.image} alt="" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', borderRadius: '1cqw' }} />
          </div>
        )}
      </div>
    </>
  );
}

function ResultView({ slide, result, theme, revealed, onRemoveWord }) {
  switch (slide.type) {
    case 'wordcloud': {
      const has = result && Object.keys(result.words || {}).length;
      if (!has) return <Waiting theme={theme} text="Die Begriffe erscheinen hier, sobald sie eingehen." />;
      return <WordCloud words={result.words} palette={theme.palette} fg={theme.fg} onRemove={onRemoveWord} fontFamily={FONT} />;
    }
    case 'poll':
      return slide.chart === 'pie' ? (
        <PollPie slide={slide} result={result} theme={theme} revealed={revealed} />
      ) : (
        <PollBars slide={slide} result={result} theme={theme} revealed={revealed} />
      );
    case 'ranking':
      return <RankingBars slide={slide} result={result} theme={theme} />;
    case 'scale':
      return <ScaleChart slide={slide} result={result} theme={theme} />;
    default:
      return null;
  }
}

function Waiting({ theme, text }) {
  return (
    <div style={{ textAlign: 'center', color: theme.muted, fontSize: '2cqw' }}>
      <div style={{ fontSize: '6cqw', marginBottom: '1cqw' }}>☁️</div>
      {text}
    </div>
  );
}

function HiddenResults({ theme, respondents }) {
  return (
    <div style={{ textAlign: 'center' }}>
      <div style={{ fontSize: '12cqw', fontWeight: 800, color: theme.accent, lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>{respondents ?? 0}</div>
      <div style={{ fontSize: '2.4cqw', color: theme.muted, marginTop: '1cqw' }}>{respondents === 1 ? 'Antwort' : 'Antworten'} bisher · Ergebnisse sind ausgeblendet</div>
    </div>
  );
}
