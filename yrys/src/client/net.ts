import { RoomManager, type Conn, type Persistence } from '../server/rooms';
import type { ClientMsg, ServerMsg } from '../shared/protocol';

export type NetStatus = 'connecting' | 'open' | 'closed';
export interface Transport {
  kind: 'online' | 'local';
  send(msg: ClientMsg): void;
  close(): void;
}

/** WebSocket transport with exponential-backoff reconnect. `onOpen` lets the app re-send `resume`. */
export function wsTransport(onMsg: (m: ServerMsg) => void, onStatus: (s: NetStatus) => void, onOpen: () => void): Transport {
  let ws: WebSocket | null = null;
  let closed = false;
  let delay = 500;
  const queue: ClientMsg[] = [];
  const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
  let ping: ReturnType<typeof setInterval> | undefined;
  const open = () => {
    onStatus('connecting');
    ws = new WebSocket(url);
    ws.onopen = () => {
      delay = 500;
      onStatus('open');
      onOpen();
      while (queue.length) ws!.send(JSON.stringify(queue.shift()));
      ping = setInterval(() => ws?.readyState === 1 && ws.send('{"type":"ping"}'), 20000);
    };
    ws.onmessage = e => { try { onMsg(JSON.parse(String(e.data))); } catch { /* ignore malformed */ } };
    ws.onclose = () => {
      clearInterval(ping);
      onStatus('closed');
      if (!closed) setTimeout(open, delay = Math.min(10000, delay * 2));
    };
    ws.onerror = () => ws?.close();
  };
  open();
  return {
    kind: 'online',
    send: m => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); else if (m.type !== 'ping') queue.push(m); },
    close: () => { closed = true; ws?.close(); },
  };
}

const LS_KEY = 'yrys.local.rooms.v1';

function lsPersistence(): Persistence {
  const read = (): Record<string, unknown> => { try { return JSON.parse(localStorage.getItem(LS_KEY) || '{}'); } catch { return {}; } };
  return {
    save(code, room) {
      const all = read();
      all[code] = room;
      // keep the 12 most recent games to stay within storage quota
      const entries = Object.entries(all).sort((a, b) => ((b[1] as { state: { updatedAt: number } }).state.updatedAt - (a[1] as { state: { updatedAt: number } }).state.updatedAt)).slice(0, 12);
      try { localStorage.setItem(LS_KEY, JSON.stringify(Object.fromEntries(entries))); } catch { /* quota or disabled storage: game continues in memory */ }
    },
    loadAll: () => Object.values(read()) as never,
    remove(code) { const all = read(); delete all[code]; try { localStorage.setItem(LS_KEY, JSON.stringify(all)); } catch { /* ignore */ } },
  };
}

let localManager: RoomManager | null = null;

/** Same room logic as the server, running in the browser against bots. */
export function localTransport(onMsg: (m: ServerMsg) => void, onStatus: (s: NetStatus) => void): Transport {
  if (!localManager) {
    localManager = new RoomManager(lsPersistence(), () => Date.now(), f => setTimeout(f, 0));
    setInterval(() => localManager!.tickAll(), 1000);
    // never lose the last action when the tab is closed or backgrounded
    const flush = () => localManager?.flush();
    addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  }
  const rm = localManager;
  const conn: Conn = { id: 'local', send: m => { const copy = JSON.stringify(m); setTimeout(() => onMsg(JSON.parse(copy)), 0); } };
  rm.connect(conn);
  setTimeout(() => onStatus('open'), 0);
  return {
    kind: 'local',
    // deep-copy to mimic a network boundary (no shared references into engine state)
    send: m => rm.handle(conn, JSON.parse(JSON.stringify(m))),
    close: () => rm.disconnect(conn),
  };
}
