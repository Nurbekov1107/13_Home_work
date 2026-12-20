import { describe, expect, it } from 'vitest';
import { RoomManager, type Conn } from '../../src/server/rooms';
import type { ServerMsg } from '../../src/shared/protocol';

function client(rm: RoomManager) {
  const inbox: ServerMsg[] = [];
  const c: Conn = { id: Math.random().toString(36), send: m => inbox.push(m) };
  rm.connect(c);
  return { c, inbox, last: <T extends ServerMsg['type']>(t: T) => [...inbox].reverse().find(m => m.type === t) as Extract<ServerMsg, { type: T }> | undefined };
}

describe('RoomManager', () => {
  const sync = (f: () => void) => f();
  it('create → join by code → start → per-player views', () => {
    const saved: Record<string, unknown> = {};
    const rm = new RoomManager({ save: (code, r) => { saved[code] = JSON.parse(JSON.stringify(r)); }, loadAll: () => [] }, () => 1000, sync);
    const a = client(rm), b = client(rm);
    rm.handle(a.c, { type: 'create', name: 'Асель', deviceId: 'devA' });
    const joined = a.last('joined')!;
    expect(joined.code).toMatch(/^[A-Z2-9]{5}$/);
    rm.handle(b.c, { type: 'join', code: joined.code.toLowerCase(), name: 'Бекзат', deviceId: 'devB' });
    expect(b.last('joined')).toBeTruthy();
    rm.handle(b.c, { type: 'lobby', op: 'start' });
    expect(b.last('error')?.key).toBe('err.hostOnly');
    rm.handle(a.c, { type: 'lobby', op: 'addBot' });
    rm.handle(a.c, { type: 'lobby', op: 'start' });
    const va = a.last('state')!.view, vb = b.last('state')!.view;
    expect(va.phase).toBe('setup');
    expect(va.me!.id).toBe(joined.playerId);
    expect(vb.me!.id).not.toBe(joined.playerId);
    expect(saved[joined.code]).toBeTruthy();
  });

  it('reconnects with token after connection loss and restores from persistence', () => {
    let store: { state: unknown; meta: unknown } | undefined;
    const persist = { save: (_c: string, r: { state: unknown; meta: unknown }) => { store = JSON.parse(JSON.stringify(r)); }, loadAll: () => (store ? [store as never] : []) };
    const rm = new RoomManager(persist, () => 1, sync);
    const a = client(rm);
    rm.handle(a.c, { type: 'create', name: 'A', deviceId: 'd1' });
    const { code, token } = a.last('joined')!;
    rm.disconnect(a.c);
    // server restart
    const rm2 = new RoomManager(persist, () => 2, sync);
    const a2 = client(rm2);
    rm2.handle(a2.c, { type: 'resume', code, token });
    expect(a2.last('joined')?.code).toBe(code);
    expect(a2.last('state')?.view.players[0].connected).toBe(true);
    rm2.handle(a2.c, { type: 'resume', code, token: 'forged' });
    expect(a2.last('error')?.key).toBe('err.badToken');
  });

  it('same device rejoining by code gets its own seat back', () => {
    const rm = new RoomManager(undefined, () => 1, sync);
    const a = client(rm), b = client(rm);
    rm.handle(a.c, { type: 'create', name: 'A', deviceId: 'd1' });
    const { code } = a.last('joined')!;
    rm.handle(b.c, { type: 'join', code, name: 'B', deviceId: 'd2' });
    const pid = b.last('joined')!.playerId;
    const b2 = client(rm);
    rm.handle(b2.c, { type: 'join', code, name: 'B again', deviceId: 'd2' });
    expect(b2.last('joined')!.playerId).toBe(pid);
    expect(rm.rooms.get(code)!.state.players.length).toBe(2);
  });

  it('rejects prototype pollution and unknown actions', () => {
    const rm = new RoomManager(undefined, () => 1, sync);
    const a = client(rm);
    rm.handle(a.c, JSON.parse('{"type":"create","name":"x","deviceId":"d","config":{"__proto__":{"polluted":1}}}'));
    expect(a.last('error')?.key).toBe('err.bad');
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    rm.handle(a.c, { type: 'create', name: 'x', deviceId: 'd' });
    rm.handle(a.c, { type: 'action', action: { t: 'hack' } } as never);
    expect(a.last('result')?.ok).toBe(false);
  });

  it('lists game history per device', () => {
    const rm = new RoomManager(undefined, () => 1, sync);
    const a = client(rm);
    rm.handle(a.c, { type: 'create', name: 'A', deviceId: 'dev-h' });
    rm.handle(a.c, { type: 'history', deviceId: 'dev-h' });
    expect(a.last('history')!.items.length).toBe(1);
    rm.handle(a.c, { type: 'history', deviceId: 'other' });
    expect(a.last('history')!.items.length).toBe(0);
  });
});
