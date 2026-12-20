/**
 * Transport-agnostic room manager. Used by the Node WebSocket server and by the
 * in-browser offline mode. All game rules live in the engine; this layer handles
 * identity (tokens), membership, authorization, broadcasting and persistence hooks.
 */
import { act, addBot, addHuman, advance, BOT_IDS, createGame, removePlayer, startGame, tick, viewFor } from '../engine/index';
import type { Action, GameConfig, GameState } from '../engine/index';
import { CODE_ALPHABET, CODE_LEN, NAME_MAX, type ClientMsg, type HistoryItem, type ServerMsg } from '../shared/protocol';

export interface RoomMeta { tokens: Record<string, string>; devices: Record<string, string> }
export interface Room { state: GameState; meta: RoomMeta; dirty: boolean }
export interface Conn { id: string; send(msg: ServerMsg): void; code?: string; playerId?: string; deviceId?: string }

export interface Persistence {
  save(code: string, room: { state: GameState; meta: RoomMeta }): void;
  loadAll(): { state: GameState; meta: RoomMeta }[];
  remove?(code: string): void;
}

const ACTIONS = new Set(['setup', 'plan', 'lifestyle', 'wantsKids', 'event', 'deposit', 'withdraw', 'loan', 'repay', 'buyInstrument', 'sellInstrument', 'buyProperty', 'sellAsset', 'rentOut', 'moveHome', 'buyCar', 'openBusiness', 'bizManage', 'sellBusiness', 'closeBusiness', 'acceptJob', 'quitJob', 'returnHome', 'insurance', 'buyOffer', 'bid', 'donate', 'deal', 'dealRespond', 'dealCancel', 'chat', 'ready', 'p2pDefault']);

export function randomId(bytes = 16): string {
  const a = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(a);
  return Array.from(a, b => b.toString(16).padStart(2, '0')).join('');
}

function randomCode(): string {
  const a = new Uint8Array(CODE_LEN);
  globalThis.crypto.getRandomValues(a);
  return Array.from(a, b => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

function cleanName(s: unknown): string {
  const n = String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, NAME_MAX);
  return n || 'Игрок';
}

/** Recursively reject prototype-polluting keys and absurd nesting in client JSON. */
export function safeJson(x: unknown, depth = 0): boolean {
  if (depth > 8) return false;
  if (x && typeof x === 'object') {
    for (const k of Object.keys(x)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') return false;
      if (!safeJson((x as Record<string, unknown>)[k], depth + 1)) return false;
    }
  }
  return true;
}

export class RoomManager {
  rooms = new Map<string, Room>();
  conns = new Set<Conn>();
  private pending = new Set<string>();
  private scheduled = false;

  constructor(private persist?: Persistence, private now: () => number = () => Date.now(), private defer: (f: () => void) => void = f => queueMicrotask(f)) {
    for (const r of persist?.loadAll() ?? []) {
      for (const p of r.state.players) if (!p.isBot) p.connected = false;
      this.rooms.set(r.state.code, { ...r, dirty: false });
    }
  }

  connect(conn: Conn) { this.conns.add(conn); }

  disconnect(conn: Conn) {
    this.conns.delete(conn);
    const room = conn.code ? this.rooms.get(conn.code) : undefined;
    if (room && conn.playerId) {
      const still = [...this.conns].some(c => c.code === conn.code && c.playerId === conn.playerId);
      const p = room.state.players.find(x => x.id === conn.playerId);
      if (p && !still) { p.connected = false; this.touch(conn.code!); }
    }
  }

  handle(conn: Conn, raw: unknown) {
    if (!raw || typeof raw !== 'object' || !safeJson(raw)) return conn.send({ type: 'error', key: 'err.bad' });
    const msg = raw as ClientMsg;
    try {
      switch (msg.type) {
        case 'ping': return conn.send({ type: 'pong', t: this.now() });
        case 'create': return this.create(conn, msg.name, msg.deviceId, msg.config);
        case 'join': return this.join(conn, msg.code, msg.name, msg.deviceId);
        case 'resume': return this.resume(conn, msg.code, msg.token);
        case 'history': return conn.send({ type: 'history', items: this.history(String(msg.deviceId ?? '')) });
        case 'leave': return this.leave(conn);
        case 'action': return this.action(conn, msg.action, (msg as { ref?: string }).ref);
        case 'lobby': return this.lobby(conn, msg);
        case 'host': return this.host(conn, msg);
        default: return conn.send({ type: 'error', key: 'err.bad' });
      }
    } catch (e) {
      console.error('handle error', e);
      conn.send({ type: 'error', key: 'err.server' });
    }
  }

  private create(conn: Conn, name: string, deviceId: string, config?: Partial<GameConfig>) {
    let code = randomCode();
    while (this.rooms.has(code)) code = randomCode();
    const playerId = 'p' + randomId(6);
    const token = randomId(18);
    const seed = randomId(8);
    const state = createGame({ id: randomId(8), code, seed, hostId: playerId, hostName: cleanName(name), config: sanitizeConfig(config), now: this.now() });
    const room: Room = { state, meta: { tokens: { [token]: playerId }, devices: { [playerId]: String(deviceId ?? '').slice(0, 64) } }, dirty: true };
    this.rooms.set(code, room);
    this.bind(conn, code, playerId, token);
  }

  private join(conn: Conn, codeRaw: string, name: string, deviceId: string) {
    const code = String(codeRaw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const room = this.rooms.get(code);
    if (!room) return conn.send({ type: 'error', key: 'err.noRoom' });
    // Same device rejoining → resume its seat
    const dev = String(deviceId ?? '').slice(0, 64);
    const existing = dev && Object.entries(room.meta.devices).find(([, d]) => d === dev)?.[0];
    if (existing) {
      const token = Object.entries(room.meta.tokens).find(([, pid]) => pid === existing)?.[0];
      if (token) return this.bind(conn, code, existing, token);
    }
    const playerId = 'p' + randomId(6);
    const res = addHuman(room.state, playerId, cleanName(name));
    if (!res.ok) return conn.send({ type: 'error', key: res.error ?? 'err.bad' });
    const token = randomId(18);
    room.meta.tokens[token] = playerId;
    room.meta.devices[playerId] = dev;
    this.bind(conn, code, playerId, token);
  }

  private resume(conn: Conn, codeRaw: string, token: string) {
    const code = String(codeRaw ?? '').toUpperCase();
    const room = this.rooms.get(code);
    const pid = room?.meta.tokens[String(token ?? '')];
    if (!room || !pid) return conn.send({ type: 'error', key: 'err.badToken' });
    this.bind(conn, code, pid, token);
  }

  private bind(conn: Conn, code: string, playerId: string, token: string) {
    const room = this.rooms.get(code)!;
    conn.code = code; conn.playerId = playerId;
    const p = room.state.players.find(x => x.id === playerId);
    if (p) p.connected = true;
    conn.send({ type: 'joined', code, token, playerId });
    this.touch(code);
  }

  private leave(conn: Conn) {
    this.disconnect(conn);
    this.conns.add(conn);
    conn.code = undefined; conn.playerId = undefined;
    conn.send({ type: 'left' });
  }

  private ctx(conn: Conn): { room: Room; pid: string } | null {
    const room = conn.code ? this.rooms.get(conn.code) : undefined;
    if (!room || !conn.playerId) { conn.send({ type: 'error', key: 'err.notInGame' }); return null; }
    return { room, pid: conn.playerId };
  }

  private action(conn: Conn, action: Action, ref?: string) {
    const c = this.ctx(conn); if (!c) return;
    if (!action || typeof action !== 'object' || !ACTIONS.has((action as { t: string }).t)) return conn.send({ type: 'result', ok: false, error: 'err.bad', ref });
    const res = act(c.room.state, c.pid, action, this.now());
    conn.send({ type: 'result', ok: res.ok, error: res.error, info: res.info, ref });
    if (res.ok) this.touch(conn.code!);
  }

  private lobby(conn: Conn, msg: Extract<ClientMsg, { type: 'lobby' }>) {
    const c = this.ctx(conn); if (!c) return;
    const g = c.room.state;
    if (g.hostId !== c.pid) return conn.send({ type: 'error', key: 'err.hostOnly' });
    let res: { ok: boolean; error?: string } = { ok: true };
    if (msg.op === 'addBot') res = addBot(g, msg.strategy && BOT_IDS.includes(msg.strategy) ? msg.strategy : undefined);
    else if (msg.op === 'remove') {
      res = removePlayer(g, String(msg.playerId));
      if (res.ok) for (const [t, pid] of Object.entries(c.room.meta.tokens)) if (pid === msg.playerId) delete c.room.meta.tokens[t];
    } else if (msg.op === 'start') res = startGame(g, this.now());
    else if (msg.op === 'config') {
      if (g.phase !== 'lobby') res = { ok: false, error: 'err.started' };
      else g.config = { ...g.config, ...sanitizeConfig({ ...g.config, ...msg.config }) };
    }
    if (!res.ok) return conn.send({ type: 'error', key: res.error ?? 'err.bad' });
    this.touch(conn.code!);
  }

  private host(conn: Conn, msg: Extract<ClientMsg, { type: 'host' }>) {
    const c = this.ctx(conn); if (!c) return;
    const g = c.room.state;
    if (g.hostId !== c.pid) return conn.send({ type: 'error', key: 'err.hostOnly' });
    if (msg.op === 'botify') {
      const p = g.players.find(x => x.id === msg.playerId);
      if (!p || p.isBot || p.id === g.hostId || p.connected) return conn.send({ type: 'error', key: 'err.bad' });
      p.isBot = true; p.bot = 'conservative'; p.name = p.name + ' 🤖';
      if (g.phase === 'year') { p.ready = true; }
      if (g.phase === 'setup' && !p.setupDone) act(g, p.id, { t: 'setup', profession: p.professionOptions![0], goal: p.goalOptions![0] }, this.now());
    } else if (msg.op === 'forceNext') {
      if (g.phase !== 'year') return conn.send({ type: 'error', key: 'err.phase' });
      for (const p of g.players) p.ready = true;
      advance(g, this.now());
    }
    this.touch(conn.code!);
  }

  history(deviceId: string): HistoryItem[] {
    if (!deviceId) return [];
    const out: HistoryItem[] = [];
    for (const room of this.rooms.values()) {
      const pid = Object.entries(room.meta.devices).find(([, d]) => d === deviceId)?.[0];
      if (!pid) continue;
      const token = Object.entries(room.meta.tokens).find(([, p]) => p === pid)?.[0];
      if (!token) continue;
      const g = room.state;
      out.push({
        code: g.code, createdAt: g.createdAt, updatedAt: g.updatedAt, phase: g.phase, year: g.year, years: g.config.years, token,
        players: g.players.map(p => { const r = g.final?.results.find(x => x.playerId === p.id); return { name: p.name, isBot: p.isBot, you: p.id === pid, rank: r?.rank, total: r?.total }; }),
      });
    }
    return out.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 50);
  }

  /** Called on a timer by the host process. */
  tickAll() {
    const t = this.now();
    for (const [code, room] of this.rooms) {
      try { if (tick(room.state, t)) this.touch(code); } catch (e) { console.error('tick error', code, e); }
    }
  }

  /** Mark a room changed: broadcast views (batched) and persist. */
  touch(code: string) {
    const room = this.rooms.get(code);
    if (!room) return;
    room.dirty = true;
    room.state.updatedAt = this.now();
    this.pending.add(code);
    if (!this.scheduled) { this.scheduled = true; this.defer(() => this.flush()); }
  }

  flush() {
    this.scheduled = false;
    const codes = [...this.pending]; this.pending.clear();
    for (const code of codes) {
      const room = this.rooms.get(code);
      if (!room) continue;
      // one broken room or a failed disk write must not take the whole server down
      try {
        for (const c of this.conns) if (c.code === code && c.playerId) c.send({ type: 'state', view: viewFor(room.state, c.playerId) });
      } catch (e) { console.error('broadcast error', code, e); }
      try {
        if (room.dirty && this.persist) { this.persist.save(code, { state: room.state, meta: room.meta }); room.dirty = false; }
      } catch (e) { console.error('persist error', code, e); }
    }
  }

  /** Drop stale rooms: idle lobbies after 7 days, anything after 120 days. */
  gc() {
    const t = this.now();
    for (const [code, room] of this.rooms) {
      const idle = t - room.state.updatedAt;
      if ((room.state.phase === 'lobby' && idle > 7 * 864e5) || idle > 120 * 864e5) { this.rooms.delete(code); this.persist?.remove?.(code); }
    }
  }
}

export function sanitizeConfig(c?: Partial<GameConfig>): Partial<GameConfig> {
  if (!c || typeof c !== 'object') return {};
  const out: Partial<GameConfig> = {};
  if (Number.isFinite(c.years)) out.years = Math.max(5, Math.min(25, Math.round(c.years!)));
  if (Number.isFinite(c.timerSec)) out.timerSec = Math.max(0, Math.min(1800, Math.round(c.timerSec!)));
  if (Number.isFinite(c.maxPlayers)) out.maxPlayers = Math.max(2, Math.min(8, Math.round(c.maxPlayers!)));
  if (Number.isFinite(c.fillBots)) out.fillBots = Math.max(0, Math.min(7, Math.round(c.fillBots!)));
  if (c.lang === 'ru' || c.lang === 'ky') out.lang = c.lang;
  if (typeof c.allowP2P === 'boolean') out.allowP2P = c.allowP2P;
  return out;
}
