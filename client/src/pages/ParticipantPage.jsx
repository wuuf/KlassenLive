import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { connect, emitAck } from '../lib/socket.js';
import { participantToken, formatCode } from '../lib/api.js';
import { getTheme } from '../lib/themes.js';
import LegalLinks from '../components/LegalLinks.jsx';

export default function ParticipantPage() {
  const { code } = useParams();
  const [state, setState] = useState(null);
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(true);
  const [ended, setEnded] = useState(false);
  const [needNick, setNeedNick] = useState(false);
  const [selfIdx, setSelfIdx] = useState(0);
  const sockRef = useRef(null);
  const nickKey = `klassenlive_nick_${code}`;

  useEffect(() => {
    const token = participantToken();
    const socket = connect();
    sockRef.current = socket;
    socket.on('connect', async () => {
      setConnected(true);
      const r = await emitAck(socket, 'participant:join', { code, token, nick: sessionStorage.getItem(nickKey) || undefined });
      if (r.error) return setError(r.error);
      setError('');
      setState(r.state);
      if (r.state.allowNicknames && sessionStorage.getItem(nickKey) === null) setNeedNick(true);
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('state', setState);
    socket.on('ended', () => setEnded(true));
    return () => socket.close();
  }, [code, nickKey]);

  const theme = getTheme(state?.theme);

  if (ended || state?.ended)
    return (
      <Screen theme={theme}>
        <div className="text-6xl mb-4">👋</div>
        <h1 className="text-2xl font-bold mb-2">Die Präsentation ist beendet.</h1>
        <p className="opacity-80">Danke fürs Mitmachen!</p>
        <Link to="/" className="underline mt-6 inline-block">Neuen Code eingeben</Link>
      </Screen>
    );

  if (error && !state)
    return (
      <Screen theme={theme}>
        <div className="text-6xl mb-4">🤔</div>
        <h1 className="text-xl font-bold mb-2">{error}</h1>
        <p className="opacity-80 mb-6">Code: {formatCode(code)}</p>
        <Link to="/" className="btn-primary">Anderen Code eingeben</Link>
      </Screen>
    );

  if (!state) return <Screen theme={theme}><p className="opacity-80">Verbinde …</p></Screen>;

  if (needNick)
    return (
      <NickScreen
        theme={theme}
        suggested={state.nick}
        onDone={async (nick) => {
          sessionStorage.setItem(nickKey, nick || '');
          if (nick) {
            const r = await emitAck(sockRef.current, 'participant:nick', { nick });
            if (r.error) return r.error;
            setState(r.state);
          }
          setNeedNick(false);
          return null;
        }}
      />
    );

  const selfPaced = state.pace === 'self';
  const slides = state.slides;
  const idx = selfPaced ? Math.min(selfIdx, slides.length - 1) : 0;
  const slide = slides[idx];

  return (
    <div className="min-h-full flex flex-col" style={{ background: theme.bg, color: theme.fg }}>
      <header className="px-4 py-3 flex items-center gap-3 text-sm" style={{ background: theme.surface }}>
        <span className="font-bold truncate flex-1">{state.title}</span>
        {state.nick && <span className="opacity-80 truncate max-w-[45%]">🙂 {state.nick}</span>}
      </header>
      {!connected && <div className="bg-amber-400 text-amber-950 text-center text-sm py-1.5 font-semibold">Verbindung unterbrochen – verbinde neu …</div>}

      <main className="flex-1 w-full max-w-xl mx-auto px-4 py-6">
        {!slide ? (
          <Centered theme={theme} icon="⏳" text="Warte auf die nächste Frage …" />
        ) : (
          <SlideInput key={slide.id} slide={slide} theme={theme} myAnswer={state.myAnswers[slide.id]} socket={sockRef.current} onState={setState} />
        )}
      </main>
      <footer className="text-center text-xs pb-4 space-x-4" style={{ color: theme.muted }}><LegalLinks newTab /></footer>

      {selfPaced && slides.length > 1 && (
        <nav className="sticky bottom-0 flex items-center gap-2 px-4 py-3" style={{ background: theme.surface }}>
          <button className="btn-secondary" disabled={idx === 0} onClick={() => setSelfIdx(idx - 1)}>← Zurück</button>
          <span className="flex-1 text-center text-sm">Frage {idx + 1} von {slides.length}</span>
          <button className="btn-secondary" disabled={idx >= slides.length - 1} onClick={() => setSelfIdx(idx + 1)}>Weiter →</button>
        </nav>
      )}
    </div>
  );
}

function Screen({ theme, children }) {
  return (
    <div className="min-h-full flex items-center justify-center p-6 text-center" style={{ background: theme.bg, color: theme.fg }}>
      <div>
        {children}
        <p className="text-xs mt-10 space-x-4" style={{ color: theme.muted }}><LegalLinks newTab /></p>
      </div>
    </div>
  );
}

function Centered({ theme, icon, text, sub }) {
  return (
    <div className="text-center py-16">
      <div className="text-6xl mb-4">{icon}</div>
      <p className="text-xl font-semibold">{text}</p>
      {sub && <p className="mt-2" style={{ color: theme.muted }}>{sub}</p>}
    </div>
  );
}

function NickScreen({ theme, suggested, onDone }) {
  const [nick, setNick] = useState('');
  const [err, setErr] = useState('');
  return (
    <Screen theme={theme}>
      <form
        className="w-full max-w-sm mx-auto"
        onSubmit={async (e) => {
          e.preventDefault();
          const r = await onDone(nick.trim());
          if (r) setErr(r);
        }}
      >
        <div className="text-5xl mb-3">🙂</div>
        <h1 className="text-xl font-bold mb-1">Wie möchtest du heißen?</h1>
        <p className="text-sm mb-4" style={{ color: theme.muted }}>Bitte keinen echten vollen Namen. Ohne Eingabe heißt du „{suggested}“.</p>
        <input className="input text-center text-lg" maxLength={20} value={nick} onChange={(e) => setNick(e.target.value)} placeholder="Spitzname" autoFocus />
        {err && <p className="text-red-500 text-sm mt-2">{err}</p>}
        <button className="btn-primary w-full mt-4 py-3">Weiter</button>
        <button type="button" className="mt-3 underline text-sm" onClick={() => onDone('')}>Überspringen</button>
      </form>
    </Screen>
  );
}

function useSubmit(socket, slideId, onState) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const submit = async (value) => {
    setBusy(true);
    setMsg('');
    const r = await emitAck(socket, 'participant:submit', { slideId, value });
    setBusy(false);
    if (r.state) onState(r.state);
    if (r.error) setMsg(r.error);
    else if (r.rejected?.length) setMsg(`Nicht erlaubt: ${r.rejected.join(', ')}`);
    return r;
  };
  return { busy, msg, submit, setMsg };
}

function Countdown({ ms, theme }) {
  const [end] = useState(() => Date.now() + ms);
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 500);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.ceil((end - Date.now()) / 1000));
  return <div className="text-center font-bold text-lg mb-3 tabular-nums" style={{ color: s <= 5 ? '#ef4444' : theme.accent }}>⏱ noch {Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</div>;
}

function SlideInput({ slide, theme, myAnswer, socket, onState }) {
  const { busy, msg, submit } = useSubmit(socket, slide.id, onState);
  const btnStyle = { background: theme.accent, color: theme.bg };

  if (slide.type === 'text')
    return <Centered theme={theme} icon="👀" text={slide.title || 'Schau nach vorne!'} sub={slide.subtitle || 'Gleich geht es weiter.'} />;

  if (slide.type === 'leaderboard') {
    const list = slide.leaderboard || [];
    return (
      <div>
        <h1 className="text-2xl font-bold text-center mb-4">{slide.title}</h1>
        <ol className="space-y-2">
          {list.map((p, i) => (
            <li key={i} className="flex gap-3 rounded-xl px-4 py-3 font-semibold" style={{ background: theme.surface }}>
              <span className="w-6">{['🥇', '🥈', '🥉'][i] || i + 1}</span>
              <span className="flex-1">{p.nick}</span>
              <span style={{ color: theme.accent }}>{p.score}</span>
            </li>
          ))}
        </ol>
        {slide.myScore != null && <p className="text-center mt-6 text-lg">Deine Punkte: <b>{slide.myScore}</b></p>}
      </div>
    );
  }

  const header = (
    <>
      {slide.timerRemaining != null && !slide.locked && <Countdown key={slide.timerRemaining} ms={slide.timerRemaining} theme={theme} />}
      <h1 className="text-2xl font-bold mb-5 leading-snug">{slide.question}</h1>
    </>
  );
  const message = msg && <p className="mt-3 text-center font-semibold text-red-500" role="alert">{msg}</p>;

  // Wortwolke: mehrere Begriffe nacheinander
  if (slide.type === 'wordcloud') {
    const sent = myAnswer || [];
    const left = slide.maxEntries - sent.length;
    return (
      <div>
        {header}
        {sent.length > 0 && (
          <div className="mb-4">
            <p className="text-sm mb-2" style={{ color: theme.muted }}>Deine Begriffe:</p>
            <div className="flex flex-wrap gap-2">{sent.map((w, i) => <span key={i} className="rounded-full px-3 py-1 font-semibold" style={{ background: theme.surface }}>{w}</span>)}</div>
          </div>
        )}
        {slide.locked ? (
          <Centered theme={theme} icon="🔒" text="Die Eingabe ist geschlossen." />
        ) : left > 0 ? (
          <WordForm key={sent.length} maxLength={slide.maxLength} left={left} busy={busy} theme={theme} btnStyle={btnStyle} onSubmit={(w) => submit([w])} />
        ) : (
          <Centered theme={theme} icon="✅" text="Danke! Deine Begriffe sind angekommen." sub="Schau nach vorne auf die Wortwolke." />
        )}
        {message}
      </div>
    );
  }

  if (myAnswer !== undefined) {
    let extra = null;
    if (slide.type === 'poll' && slide.correct) {
      const ok = myAnswer.length === slide.correct.length && myAnswer.every((i) => slide.correct.includes(i));
      extra = ok
        ? <Centered theme={theme} icon="🎉" text="Richtig!" />
        : <Centered theme={theme} icon="😕" text="Leider falsch." sub={`Richtig: ${slide.correct.map((i) => slide.options[i]?.text).join(', ')}`} />;
    }
    return (
      <div>
        <h1 className="text-2xl font-bold mb-5 leading-snug">{slide.question}</h1>
        {extra || <Centered theme={theme} icon="✅" text="Danke! Deine Antwort ist angekommen." sub={slide.isQuiz ? 'Die Lösung kommt gleich.' : 'Schau nach vorne auf die Ergebnisse.'} />}
      </div>
    );
  }

  if (slide.locked)
    return (
      <div>
        <h1 className="text-2xl font-bold mb-5 leading-snug">{slide.question}</h1>
        <Centered theme={theme} icon="🔒" text="Die Abstimmung ist geschlossen." />
      </div>
    );

  if (slide.type === 'poll') return <div>{header}<PollForm slide={slide} theme={theme} busy={busy} btnStyle={btnStyle} onSubmit={submit} />{message}</div>;
  if (slide.type === 'ranking') return <div>{header}<RankingForm slide={slide} theme={theme} busy={busy} btnStyle={btnStyle} onSubmit={submit} />{message}</div>;
  if (slide.type === 'scale') return <div>{header}<ScaleForm slide={slide} theme={theme} busy={busy} btnStyle={btnStyle} onSubmit={submit} />{message}</div>;
  return null;
}

function WordForm({ maxLength, left, busy, theme, btnStyle, onSubmit }) {
  const [w, setW] = useState('');
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (w.trim()) onSubmit(w.trim());
      }}
    >
      <input
        className="w-full rounded-xl border-2 px-4 py-4 text-xl bg-white text-slate-900 focus:outline-none"
        style={{ borderColor: theme.accent }}
        maxLength={maxLength}
        value={w}
        onChange={(e) => setW(e.target.value)}
        placeholder="Dein Begriff"
        autoFocus
        enterKeyHint="send"
      />
      <div className="flex justify-between text-sm mt-1" style={{ color: theme.muted }}>
        <span>{left === 1 ? 'Noch 1 Begriff' : `Noch ${left} Begriffe`}</span>
        <span>{w.length}/{maxLength}</span>
      </div>
      <button className="btn w-full mt-4 py-4 text-lg" style={btnStyle} disabled={busy || !w.trim()}>Abschicken</button>
    </form>
  );
}

function PollForm({ slide, theme, busy, btnStyle, onSubmit }) {
  const [picked, setPicked] = useState([]);
  const toggle = (i) => setPicked(slide.multiple ? (picked.includes(i) ? picked.filter((x) => x !== i) : [...picked, i]) : [i]);
  return (
    <div>
      {slide.multiple && <p className="text-sm mb-3" style={{ color: theme.muted }}>Mehrere Antworten möglich.</p>}
      <div className="space-y-3" role={slide.multiple ? 'group' : 'radiogroup'}>
        {slide.options.map((o, i) => {
          const on = picked.includes(i);
          return (
            <button
              key={i}
              role={slide.multiple ? 'checkbox' : 'radio'}
              aria-checked={on}
              onClick={() => toggle(i)}
              className="w-full flex items-center gap-3 rounded-xl border-2 px-4 py-4 text-left text-lg font-semibold transition"
              style={{ borderColor: on ? theme.accent : theme.surface, background: on ? theme.surface : 'transparent' }}
            >
              <span className={`size-6 shrink-0 border-2 flex items-center justify-center ${slide.multiple ? 'rounded-md' : 'rounded-full'}`} style={{ borderColor: theme.accent, background: on ? theme.accent : 'transparent', color: theme.bg }}>
                {on ? '✓' : ''}
              </span>
              {o.image && <img src={o.image} alt="" className="h-14 w-14 object-cover rounded-lg" />}
              <span>{o.text}</span>
            </button>
          );
        })}
      </div>
      <button className="btn w-full mt-5 py-4 text-lg" style={btnStyle} disabled={busy || !picked.length} onClick={() => onSubmit(picked)}>Abstimmen</button>
    </div>
  );
}

function RankingForm({ slide, theme, busy, btnStyle, onSubmit }) {
  const [order, setOrder] = useState([]);
  const n = slide.items.length;
  const tap = (i) => setOrder(order.includes(i) ? order.filter((x) => x !== i) : [...order, i]);
  const moveIn = (pos, dir) => {
    const next = [...order];
    const j = pos + dir;
    if (j < 0 || j >= next.length) return;
    [next[pos], next[j]] = [next[j], next[pos]];
    setOrder(next);
  };
  const done = order.length === n;
  const rest = slide.items.map((_, i) => i).filter((i) => !order.includes(i));
  return (
    <div>
      <p className="text-sm mb-3" style={{ color: theme.muted }}>Tippe die Punkte in deiner Reihenfolge an – das Wichtigste zuerst.</p>
      {order.length > 0 && (
        <ol className="space-y-2 mb-4">
          {order.map((i, pos) => (
            <li key={i} className="flex items-center gap-2 rounded-xl px-3 py-3 font-semibold" style={{ background: theme.surface }}>
              <span className="size-8 shrink-0 rounded-full flex items-center justify-center font-bold" style={{ background: theme.accent, color: theme.bg }}>{pos + 1}</span>
              <span className="flex-1">{slide.items[i]}</span>
              <button className="px-2 text-xl" aria-label="Nach oben" onClick={() => moveIn(pos, -1)} disabled={pos === 0}>↑</button>
              <button className="px-2 text-xl" aria-label="Nach unten" onClick={() => moveIn(pos, 1)} disabled={pos === order.length - 1}>↓</button>
              <button className="px-2 text-xl opacity-70" aria-label="Entfernen" onClick={() => tap(i)}>✕</button>
            </li>
          ))}
        </ol>
      )}
      <div className="space-y-2">
        {rest.map((i) => (
          <button key={i} className="w-full rounded-xl border-2 border-dashed px-4 py-3 text-left font-semibold" style={{ borderColor: theme.muted }} onClick={() => tap(i)}>
            {slide.items[i]}
          </button>
        ))}
      </div>
      <button className="btn w-full mt-5 py-4 text-lg" style={btnStyle} disabled={busy || !done} onClick={() => onSubmit(order)}>
        {done ? 'Reihenfolge abschicken' : `Noch ${n - order.length} antippen`}
      </button>
    </div>
  );
}

function ScaleForm({ slide, theme, busy, btnStyle, onSubmit }) {
  const mid = Math.round((slide.min + slide.max) / 2);
  const [vals, setVals] = useState(slide.statements.map(() => mid));
  const [touched, setTouched] = useState(slide.statements.map(() => false));
  return (
    <div className="space-y-6">
      {slide.statements.map((st, i) => (
        <div key={i}>
          <p className="font-semibold mb-2">{st}</p>
          <div className="flex items-center gap-3">
            <input
              type="range"
              min={slide.min}
              max={slide.max}
              step={1}
              value={vals[i]}
              className="flex-1 h-10"
              style={{ accentColor: theme.accent }}
              aria-label={st}
              onChange={(e) => {
                setVals(vals.map((v, j) => (j === i ? Number(e.target.value) : v)));
                setTouched(touched.map((t, j) => (j === i ? true : t)));
              }}
            />
            <span className="w-10 text-center text-2xl font-bold tabular-nums" style={{ color: touched[i] ? theme.accent : theme.muted }}>{vals[i]}</span>
          </div>
          <div className="flex justify-between text-sm font-semibold px-1 -mt-1 mr-13" style={{ color: theme.muted }} aria-hidden>
            {Array.from({ length: slide.max - slide.min + 1 }, (_, k) => <span key={k}>{slide.min + k}</span>)}
          </div>
          <div className="flex justify-between text-xs mt-1" style={{ color: theme.muted }}>
            <span>{slide.minLabel}</span>
            <span>{slide.maxLabel}</span>
          </div>
        </div>
      ))}
      <button className="btn w-full py-4 text-lg" style={btnStyle} disabled={busy} onClick={() => onSubmit(vals)}>Abschicken</button>
    </div>
  );
}
