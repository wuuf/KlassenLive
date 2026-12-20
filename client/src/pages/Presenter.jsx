import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, getConfig, joinBase, formatCode, BASE } from '../lib/api.js';
import { connect, emitAck } from '../lib/socket.js';
import { getTheme, SLIDE_TYPES } from '../lib/themes.js';
import SlideView from '../components/SlideView.jsx';
import QRCode from '../components/QRCode.jsx';

const INTERACTIVE = new Set(['wordcloud', 'poll', 'ranking', 'scale']);

export default function Presenter() {
  const { id } = useParams();
  const nav = useNavigate();
  const [setup, setSetup] = useState(null); // { slides, theme, fontScale, settings }
  const [live, setLive] = useState(null); // presenter state from server
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(true);
  const [qrBig, setQrBig] = useState(true);
  const [modOpen, setModOpen] = useState(false);
  const [timerMenu, setTimerMenu] = useState(false);
  const [base, setBase] = useState(window.location.origin);
  const [offset, setOffset] = useState(0);
  const [, tick] = useState(0);
  const sockRef = useRef(null);
  const codeRef = useRef(null);

  useEffect(() => {
    getConfig().then((c) => setBase(joinBase(c)));
  }, []);

  useEffect(() => {
    let socket;
    let cancelled = false;
    (async () => {
      try {
        const { code } = await api(`/presentations/${id}/live`, { method: 'POST', body: {} });
        if (cancelled) return;
        codeRef.current = code;
        socket = connect();
        sockRef.current = socket;
        const join = async () => {
          const r = await emitAck(socket, 'presenter:join', { code: codeRef.current });
          if (r.error) return setError(r.error);
          setSetup({ slides: r.slides, theme: r.theme, fontScale: r.fontScale, settings: r.settings });
          setLive(r.state);
          setOffset(r.state.serverNow - Date.now());
        };
        socket.on('connect', () => { setConnected(true); join(); });
        socket.on('disconnect', () => setConnected(false));
        socket.on('pstate', (st) => {
          setLive(st);
          setOffset(st.serverNow - Date.now());
        });
      } catch (e) {
        setError(e.message);
      }
    })();
    return () => {
      cancelled = true;
      socket?.close();
    };
  }, [id]);

  // Countdown-Anzeige aktualisieren
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);

  const send = useCallback(async (event, payload) => {
    const r = await emitAck(sockRef.current, event, payload);
    if (r?.error) setError(r.error);
    return r;
  }, []);

  const slides = setup?.slides || [];
  const current = live?.current ?? 0;
  const slide = slides[current];
  const st = slide ? live?.state?.[slide.id] : null;
  const result = slide ? live?.results?.[slide.id] : null;

  const go = useCallback((i) => {
    if (i >= 0 && i < slides.length) send('presenter:goto', { index: i });
  }, [send, slides.length]);
  const patch = useCallback((p) => slide && send('presenter:slideState', { slideId: slide.id, patch: p }), [send, slide]);

  // Tastatur & Presenter-Fernbedienungen
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.closest('input, textarea, select')) return;
      if (['ArrowRight', 'PageDown', ' ', 'Enter'].includes(e.key)) { e.preventDefault(); go(current + 1); }
      else if (['ArrowLeft', 'PageUp', 'Backspace'].includes(e.key)) { e.preventDefault(); go(current - 1); }
      else if (e.key === 'h' && st) patch({ hidden: !st.hidden });
      else if (e.key === 'l' && st) patch({ locked: !st.locked });
      else if (e.key === 'q') setQrBig((v) => !v);
      else if (e.key === 'f') toggleFullscreen();
      else if (e.key === 'Escape') { setQrBig(false); setModOpen(false); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, current, st, patch]);

  if (error && !setup)
    return (
      <div className="min-h-full flex items-center justify-center bg-slate-900 text-white p-6 text-center">
        <div>
          <p className="text-xl mb-4">{error}</p>
          <Link className="btn-secondary" to="/app">Zur Übersicht</Link>
        </div>
      </div>
    );
  if (!setup || !live) return <div className="min-h-full bg-slate-900 text-slate-300 flex items-center justify-center">Sitzung wird gestartet …</div>;

  const theme = getTheme(setup.theme);
  const joinUrl = `${base}/j/${live.code}`;
  const displayHost = base.replace(/^https?:\/\//, '');
  const interactive = slide && INTERACTIVE.has(slide.type);
  const remaining = st?.timerEnd ? Math.max(0, Math.ceil((st.timerEnd - (Date.now() + offset)) / 1000)) : null;

  if (live.ended)
    return (
      <div className="min-h-full flex items-center justify-center bg-slate-900 text-white p-6 text-center">
        <div className="space-y-4">
          <p className="text-2xl font-bold">Sitzung beendet</p>
          <p className="text-slate-300">Die Ergebnisse sind gespeichert.</p>
          <div className="flex gap-3 justify-center">
            <Link className="btn-primary" to={`/app/results/${live.id}`}>Ergebnisse &amp; PDF</Link>
            <Link className="btn-secondary" to="/app">Zur Übersicht</Link>
          </div>
        </div>
      </div>
    );

  return (
    <div className="h-full flex flex-col select-none" style={{ background: theme.bg === '#ffffff' ? '#e5e7eb' : '#000' }}>
      {/* Beitrittsleiste */}
      <div className="flex items-center gap-4 px-5 py-2 text-lg" style={{ background: theme.surface, color: theme.fg }}>
        <span>
          Mitmachen auf <b>{displayHost}</b> mit Code{' '}
          <b className="text-2xl tracking-widest" style={{ color: theme.accent }}>{formatCode(live.code)}</b>
        </span>
        <button onClick={() => setQrBig(true)} className="rounded bg-white p-0.5" aria-label="QR-Code groß anzeigen">
          <QRCode value={joinUrl} className="w-9 h-9 [&_svg]:w-full [&_svg]:h-full" />
        </button>
        <span className="ml-auto text-base" style={{ color: theme.muted }}>
          {!connected && <span className="text-red-500 font-bold mr-3">● Verbindung unterbrochen</span>}
          👥 {live.participantCount} verbunden
        </span>
      </div>

      {/* Bühne */}
      <div className="flex-1 min-h-0 flex items-center justify-center p-3 relative">
        <div className="relative" style={{ width: 'min(100%, calc((100vh - 140px) * 16 / 9))' }}>
          <SlideView
            slide={slide}
            themeId={setup.theme}
            fontScale={setup.fontScale}
            result={result}
            state={st}
            leaderboard={live.leaderboard}
            onRemoveWord={slide?.type === 'wordcloud' ? (key) => send('presenter:removeWord', { slideId: slide.id, key }) : undefined}
            footer={remaining != null && (
              <div className="absolute left-[2cqw] bottom-[1.2cqw] font-extrabold tabular-nums" style={{ fontSize: '3cqw', color: remaining <= 5 ? '#ef4444' : theme.accent }}>
                ⏱ {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}
              </div>
            )}
          />
        </div>

        {qrBig && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/75" onClick={() => setQrBig(false)}>
            <div className="bg-white rounded-3xl p-8 text-center text-slate-900 shadow-2xl max-w-[90vw]" onClick={(e) => e.stopPropagation()}>
              <p className="text-2xl font-semibold mb-1">Scanne den Code oder gehe auf</p>
              <p className="text-3xl font-bold text-blue-700 mb-4 break-all">{displayHost}</p>
              <QRCode value={joinUrl} className="mx-auto w-[min(52vh,70vw)] [&_svg]:w-full [&_svg]:h-auto" />
              <p className="text-xl mt-4">Code</p>
              <p className="text-7xl font-extrabold tracking-[0.15em] tabular-nums">{formatCode(live.code)}</p>
              <button className="btn-primary mt-6 text-lg px-8" onClick={() => setQrBig(false)}>Los geht's</button>
            </div>
          </div>
        )}

        {modOpen && slide?.type === 'wordcloud' && (
          <ModerationPanel result={result} onRemove={(key) => send('presenter:removeWord', { slideId: slide.id, key })} onUnblock={(key) => send('presenter:unblockWord', { slideId: slide.id, key })} onClose={() => setModOpen(false)} />
        )}
      </div>

      {/* Steuerleiste */}
      <div className="bg-slate-900 text-white px-3 py-2 flex flex-wrap items-center gap-1 no-print">
        <Link to="/app" className="ctrl" title="Zur Übersicht (Sitzung läuft weiter)">⌂</Link>
        <button className="ctrl" onClick={() => go(current - 1)} disabled={current === 0} aria-label="Vorherige Folie">◀</button>
        <select
          className="bg-slate-800 rounded-lg px-2 py-2 text-sm max-w-56"
          value={current}
          onChange={(e) => go(Number(e.target.value))}
          aria-label="Folie wählen"
        >
          {slides.map((s, i) => <option key={s.id} value={i}>{i + 1}. {SLIDE_TYPES[s.type]?.icon} {(s.title || s.question || '').slice(0, 40)}</option>)}
        </select>
        <button className="ctrl" onClick={() => go(current + 1)} disabled={current >= slides.length - 1} aria-label="Nächste Folie">▶</button>
        <span className="w-px h-6 bg-white/20 mx-1" />

        {interactive && (
          <>
            <button className={`ctrl ${st.hidden ? 'ctrl-on' : ''}`} onClick={() => patch({ hidden: !st.hidden })} title="Taste H">
              {st.hidden ? '👁 Ergebnisse einblenden' : '🙈 Ergebnisse ausblenden'}
            </button>
            <button className={`ctrl ${st.locked ? 'ctrl-on' : ''}`} onClick={() => patch({ locked: !st.locked })} title="Taste L">
              {st.locked ? '🔓 Abstimmung öffnen' : '🔒 Abstimmung schließen'}
            </button>
            <div className="relative">
              <button className={`ctrl ${remaining != null ? 'ctrl-on' : ''}`} onClick={() => setTimerMenu(!timerMenu)}>⏱ {remaining != null ? 'Timer läuft' : 'Timer'}</button>
              {timerMenu && (
                <div className="absolute bottom-12 left-0 bg-slate-800 rounded-lg p-1 flex flex-col min-w-36 z-40 shadow-xl">
                  {[15, 30, 60, 90, 120, 180, 300].map((s) => (
                    <button key={s} className="ctrl justify-start" onClick={() => { send('presenter:timer', { slideId: slide.id, seconds: s }); setTimerMenu(false); }}>
                      {s < 60 ? `${s} Sekunden` : `${s / 60} Minute${s === 60 ? '' : 'n'}`}
                    </button>
                  ))}
                  {remaining != null && <button className="ctrl justify-start text-red-300" onClick={() => { send('presenter:timer', { slideId: slide.id, seconds: 0 }); setTimerMenu(false); }}>Timer stoppen</button>}
                </div>
              )}
            </div>
            {slide.type === 'poll' && slide.correct?.length > 0 && (
              <button className={`ctrl ${st.revealed ? 'ctrl-on' : ''}`} onClick={() => patch({ revealed: !st.revealed })}>✅ {st.revealed ? 'Lösung verbergen' : 'Lösung zeigen'}</button>
            )}
            {slide.type === 'wordcloud' && <button className={`ctrl ${modOpen ? 'ctrl-on' : ''}`} onClick={() => setModOpen(!modOpen)}>🛡 Moderation</button>}
            <button
              className="ctrl"
              onClick={() => window.confirm('Alle Antworten dieser Folie löschen? Die SuS können danach erneut antworten.') && send('presenter:reset', { slideId: slide.id })}
            >
              ↺ Zurücksetzen
            </button>
            <span className="w-px h-6 bg-white/20 mx-1" />
          </>
        )}

        <button
          className={`ctrl ${live.pace === 'self' ? 'ctrl-on' : ''}`}
          onClick={() => send('presenter:pace', { pace: live.pace === 'self' ? 'teacher' : 'self' })}
          title="Im eigenen Tempo können SuS alle Fragen selbst durchgehen."
        >
          {live.pace === 'self' ? '🚶 Eigenes Tempo (an)' : '👩‍🏫 Lehrkraft-Tempo'}
        </button>

        <div className="ml-auto flex items-center gap-1">
          {error && <span className="text-red-300 text-sm mr-2" onClick={() => setError('')}>{error}</span>}
          <button className="ctrl" onClick={() => setQrBig(true)} title="Taste Q">▦ QR</button>
          <button className="ctrl" onClick={toggleFullscreen} title="Taste F">⛶ Vollbild</button>
          <a className="ctrl" href={`${BASE}/app/results/${live.id}?print=1`} target="_blank" rel="noreferrer">⬇ PDF</a>
          <button
            className="ctrl text-red-300"
            onClick={async () => {
              if (!window.confirm('Sitzung beenden? Die SuS werden getrennt, die Ergebnisse bleiben gespeichert.')) return;
              await send('presenter:end', {});
              nav(`/app/results/${live.id}`);
            }}
          >
            ■ Beenden
          </button>
        </div>
      </div>
    </div>
  );
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.();
}

function ModerationPanel({ result, onRemove, onUnblock, onClose }) {
  const words = Object.entries(result?.words || {}).sort((a, b) => b[1].count - a[1].count);
  return (
    <div className="absolute right-4 top-4 bottom-4 w-80 z-20 bg-white rounded-xl shadow-2xl flex flex-col text-slate-900">
      <div className="flex items-center px-4 py-3 border-b">
        <h2 className="font-bold flex-1">Moderation</h2>
        <button className="btn-ghost px-2 py-1" onClick={onClose} aria-label="Schließen">✕</button>
      </div>
      <p className="px-4 py-2 text-xs text-slate-500">Entfernte Begriffe verschwinden sofort und können nicht erneut eingereicht werden. Tipp: Du kannst auch direkt auf ein Wort in der Wolke klicken.</p>
      <ul className="flex-1 overflow-y-auto px-2">
        {words.length === 0 && <li className="px-2 py-4 text-slate-500 text-sm">Noch keine Begriffe.</li>}
        {words.map(([key, w]) => (
          <li key={key} className="flex items-center gap-2 px-2 py-1.5 rounded hover:bg-slate-100">
            <span className="flex-1 truncate">{w.text}</span>
            <span className="text-sm text-slate-500 tabular-nums">{w.count}×</span>
            <button className="text-red-700 text-sm font-semibold px-2" onClick={() => onRemove(key)}>Entfernen</button>
          </li>
        ))}
      </ul>
      {result?.blocked?.length > 0 && (
        <div className="border-t px-4 py-2 max-h-40 overflow-y-auto">
          <p className="text-xs font-semibold text-slate-500 mb-1">Gesperrt</p>
          <div className="flex flex-wrap gap-1">
            {result.blocked.map((k) => (
              <button key={k} className="text-xs bg-slate-100 rounded-full px-2 py-0.5 hover:bg-slate-200" title="Wieder zulassen" onClick={() => onUnblock(k)}>
                {k} ↺
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
