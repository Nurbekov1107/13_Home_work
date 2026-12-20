import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Action, GameConfig, GameView, Lang } from '../engine/index';
import type { ClientMsg, HistoryItem, ServerMsg } from '../shared/protocol';
import { makeT } from './i18n';
import { localTransport, wsTransport, type NetStatus, type Transport } from './net';

export const SOLO_ONLY = import.meta.env.MODE === 'solo';

const ls = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* storage disabled */ } },
};

interface Session { mode: 'online' | 'local'; code: string; token: string }

function deviceId(): string {
  let id = ls.get('yrys.device');
  if (!id) { const a = new Uint8Array(12); crypto.getRandomValues(a); id = Array.from(a, b => b.toString(16).padStart(2, '0')).join(''); ls.set('yrys.device', id); }
  return id;
}

export function useGame() {
  const [lang, setLangState] = useState<Lang>(() => (ls.get('yrys.lang') as Lang) || 'ru');
  const [name, setNameState] = useState(() => ls.get('yrys.name') || '');
  const [view, setView] = useState<GameView | null>(null);
  const [status, setStatus] = useState<NetStatus>('connecting');
  const [online, setOnline] = useState<boolean | null>(SOLO_ONLY ? false : null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState<Session | null>(() => { try { return JSON.parse(ls.get('yrys.session') || 'null'); } catch { return null; } });
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const tr = useMemo(() => makeT(lang), [lang]);
  const online$ = useRef<Transport | null>(null);
  const local$ = useRef<Transport | null>(null);
  const dev = useMemo(deviceId, []);
  const pendingMode = useRef<'online' | 'local'>('online');
  const errTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const showError = useCallback((key: string) => {
    setError(key);
    clearTimeout(errTimer.current);
    errTimer.current = setTimeout(() => setError(null), 3500);
  }, []);

  const onMsg = useCallback((mode: 'online' | 'local') => (m: ServerMsg) => {
    switch (m.type) {
      case 'joined': {
        const s = { mode, code: m.code, token: m.token };
        ls.set('yrys.session', JSON.stringify(s));
        setSession(s);
        if (mode === 'online' || SOLO_ONLY) history$();
        break;
      }
      case 'state':
        if (sessionRef.current?.mode === mode) setView(m.view);
        break;
      case 'history':
        setHistory(h => mode === 'online' ? [...h.filter(x => (x as HistoryItem & { local?: boolean }).local), ...m.items] : [...h.filter(x => !(x as HistoryItem & { local?: boolean }).local), ...m.items.map(x => ({ ...x, local: true }))]);
        break;
      case 'error':
        if (m.key === 'err.badToken' || m.key === 'err.noRoom') {
          if (sessionRef.current?.mode === mode) { ls.set('yrys.session', null); setSession(null); setView(null); }
        }
        showError(m.key);
        break;
      case 'result':
        if (!m.ok && m.error) showError(m.error);
        break;
      case 'left':
        break;
    }
  }, [showError]); // eslint-disable-line react-hooks/exhaustive-deps

  const history$ = useCallback(() => {
    online$.current?.send({ type: 'history', deviceId: dev });
    local$.current?.send({ type: 'history', deviceId: dev });
  }, [dev]);

  // Connect transports once
  useEffect(() => {
    local$.current = localTransport(onMsg('local'), () => {});
    local$.current.send({ type: 'history', deviceId: dev });
    const s = sessionRef.current;
    if (s?.mode === 'local') local$.current.send({ type: 'resume', code: s.code, token: s.token });
    if (SOLO_ONLY) { setStatus('open'); return; }
    let everOpen = false;
    const failTimer = setTimeout(() => { if (!everOpen) setOnline(false); }, 4000);
    online$.current = wsTransport(onMsg('online'), st => { setStatus(st); if (st === 'open') { everOpen = true; setOnline(true); } }, () => {
      const cur = sessionRef.current;
      if (cur?.mode === 'online') online$.current!.send({ type: 'resume', code: cur.code, token: cur.token });
      online$.current!.send({ type: 'history', deviceId: dev });
    });
    return () => { clearTimeout(failTimer); online$.current?.close(); local$.current?.close(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const tp = (mode: 'online' | 'local') => (mode === 'online' ? online$.current : local$.current);
  const send = useCallback((m: ClientMsg) => {
    const s = sessionRef.current;
    const t = tp(s?.mode ?? pendingMode.current);
    if (!t) return showError('err.offline');
    t.send(m);
  }, [showError]);

  const api = {
    lang, tr, name, view, status, online, history, error, session, deviceId: dev,
    setLang: (l: Lang) => { setLangState(l); ls.set('yrys.lang', l); document.documentElement.lang = l === 'ky' ? 'ky' : 'ru'; },
    setName: (n: string) => { setNameState(n); ls.set('yrys.name', n); },
    create: (mode: 'online' | 'local', config?: Partial<GameConfig>) => {
      pendingMode.current = mode; setView(null);
      sessionRef.current = null; setSession(null);
      tp(mode)?.send({ type: 'create', name: name || (lang === 'ky' ? 'Оюнчу' : 'Игрок'), deviceId: dev, config });
    },
    join: (code: string) => {
      pendingMode.current = 'online'; setView(null);
      sessionRef.current = null; setSession(null);
      online$.current?.send({ type: 'join', code, name: name || (lang === 'ky' ? 'Оюнчу' : 'Игрок'), deviceId: dev });
    },
    resume: (h: HistoryItem & { local?: boolean }) => {
      const mode = h.local ? 'local' : 'online';
      pendingMode.current = mode; setView(null);
      const s = { mode, code: h.code, token: h.token } as Session;
      sessionRef.current = s; setSession(s);
      tp(mode)?.send({ type: 'resume', code: h.code, token: h.token });
    },
    leave: () => {
      send({ type: 'leave' });
      ls.set('yrys.session', null); setSession(null); setView(null);
      history$();
    },
    act: (action: Action) => send({ type: 'action', action }),
    lobby: (m: Extract<ClientMsg, { type: 'lobby' }>) => send(m),
    host: (m: Extract<ClientMsg, { type: 'host' }>) => send(m),
    refreshHistory: history$,
    showError,
  };
  return api;
}
export type GameApi = ReturnType<typeof useGame>;
