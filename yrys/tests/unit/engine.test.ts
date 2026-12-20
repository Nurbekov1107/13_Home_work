import { describe, expect, it } from 'vitest';
import { act, addBot, addHuman, advance, createGame, startGame, viewFor } from '../../src/engine/index';
import { netWorth } from '../../src/engine/finance';
import { rngFor } from '../../src/engine/rng';
import type { GameState } from '../../src/engine/types';

function botGame(seed: string, n = 4, years = 15): GameState {
  const g = createGame({ id: 'g', code: 'T', seed, hostId: 'h', hostName: 'H', config: { years }, now: 0 });
  g.players = [];
  const strats = ['disciplined', 'aggressive', 'spender', 'entrepreneur', 'gambler', 'family'] as const;
  for (let i = 0; i < n; i++) addBot(g, strats[i]);
  g.hostId = g.players[0].id;
  startGame(g, 0);
  while (g.phase === 'year') advance(g, 0, false);
  return g;
}

function deepNumbersFinite(x: unknown, path = ''): string[] {
  const bad: string[] = [];
  if (typeof x === 'number' && !Number.isFinite(x)) bad.push(path);
  else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) bad.push(...deepNumbersFinite(v, path + '.' + k));
  return bad;
}

describe('rng', () => {
  it('is deterministic and keyed', () => {
    expect(rngFor('s', 'a', 1).next()).toBe(rngFor('s', 'a', 1).next());
    expect(rngFor('s', 'a', 1).next()).not.toBe(rngFor('s', 'a', 2).next());
  });
});

describe('full bot game', () => {
  it('finishes with results for every player', () => {
    const g = botGame('t-finish');
    expect(g.phase).toBe('finished');
    expect(g.final?.results.length).toBe(4);
    expect(g.year).toBe(16);
  });

  it('is fully deterministic for the same seed', () => {
    const a = botGame('t-det'); const b = botGame('t-det');
    expect(JSON.stringify(a.final)).toBe(JSON.stringify(b.final));
    expect(a.macro.fx).toBe(b.macro.fx);
  });

  it('never produces NaN/Infinity in state across many seeds', () => {
    for (let i = 0; i < 25; i++) {
      const g = botGame('t-nan-' + i, 6);
      expect(deepNumbersFinite(g)).toEqual([]);
    }
  });

  it('keeps pillar scores within 0..100', () => {
    for (let i = 0; i < 20; i++) {
      const g = botGame('t-pill-' + i, 5);
      for (const r of g.final!.results) for (const v of Object.values(r.pillars)) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(100); }
    }
  });

  it("does not let a player's choice change another player's random events", () => {
    // Same seed, player 0 plays different strategies; player 1 must receive identical first-year events.
    const mk = (s: 'disciplined' | 'spender') => {
      const g = createGame({ id: 'g', code: 'T', seed: 'iso', hostId: 'h', hostName: 'H', now: 0 });
      g.players = []; addBot(g, s); addBot(g, 'conservative'); g.hostId = g.players[0].id;
      startGame(g, 0);
      return g;
    };
    const a = mk('disciplined'), b = mk('spender');
    // professions dealt are seeded by slot, not by strategy
    expect(a.players[1].professionOptions).toEqual(b.players[1].professionOptions);
  });
});

describe('multiplayer flow & hidden information', () => {
  function humanGame() {
    const g = createGame({ id: 'g', code: 'ABCD', seed: 'hum', hostId: 'u1', hostName: 'Asel', now: 0 });
    expect(addHuman(g, 'u2', 'Bekzat').ok).toBe(true);
    addBot(g, 'conservative');
    startGame(g, 0);
    for (const uid of ['u1', 'u2']) {
      const p = g.players.find(x => x.id === uid)!;
      const r = act(g, uid, { t: 'setup', profession: p.professionOptions![0], goal: p.goalOptions![0] }, 1);
      expect(r.ok).toBe(true);
    }
    return g;
  }

  it('starts the first year once everyone chose a character', () => {
    const g = humanGame();
    expect(g.phase).toBe('year');
    expect(g.year).toBe(1);
  });

  it('advances only when all humans are ready', () => {
    const g = humanGame();
    act(g, 'u1', { t: 'ready', value: true }, 2);
    expect(g.year).toBe(1);
    for (const p of g.players.filter(x => !x.isBot)) for (const pe of [...p.pending]) {
      // answer events with the first available option via the view
      const v = viewFor(g, p.id);
      const ev = v.me!.pending.find(e => e.uid === pe.uid)!;
      act(g, p.id, { t: 'event', uid: pe.uid, option: ev.options.find(o => o.available)!.id }, 3);
    }
    act(g, 'u1', { t: 'ready', value: true }, 4);
    act(g, 'u2', { t: 'ready', value: true }, 4);
    expect(g.year).toBe(2);
  });

  it("view hides other players' money, goals and hidden offer values", () => {
    const g = humanGame();
    const v = viewFor(g, 'u1');
    const other = v.players.find(x => x.id === 'u2') as unknown as Record<string, unknown>;
    expect(other.cash).toBeUndefined();
    expect(other.goal).toBeUndefined();
    expect(other.loans).toBeUndefined();
    expect(v.me!.id).toBe('u1');
    for (const a of v.auctions) expect((a as unknown as Record<string, unknown>).trueValue).toBeUndefined();
    const s = JSON.stringify(v);
    expect(s).not.toContain('"nextPhase"');
    const u2 = g.players.find(x => x.id === 'u2')!;
    if (u2.goal) expect(JSON.stringify(v.players)).not.toContain(u2.goal);
  });

  it('rejects invalid actions without changing state', () => {
    const g = humanGame();
    const before = JSON.stringify(g.players[0]);
    expect(act(g, 'u1', { t: 'withdraw', amount: 1e12 }, 5).ok).toBe(false);
    expect(act(g, 'u1', { t: 'deposit', amount: -5 }, 5).ok).toBe(false);
    expect(act(g, 'u1', { t: 'lifestyle', level: 9 }, 5).ok).toBe(false);
    expect(act(g, 'nobody', { t: 'ready', value: true }, 5).ok).toBe(false);
    expect(JSON.stringify(g.players[0])).toBe(before);
  });

  it('cash gift deal conserves money', () => {
    const g = humanGame();
    const a = g.players.find(x => x.id === 'u1')!, b = g.players.find(x => x.id === 'u2')!;
    a.cash = 100000; b.cash = 5000;
    const total = a.cash + b.cash;
    const r = act(g, 'u1', { t: 'deal', deal: { to: 'u2', kind: 'gift', give: { cash: 30000 }, get: {} } }, 6);
    expect(r.ok).toBe(true);
    const id = r.info!.dealId as string;
    expect(act(g, 'u2', { t: 'dealRespond', dealId: id, accept: true }, 7).ok).toBe(true);
    expect(a.cash + b.cash).toBe(total);
    expect(b.cash).toBe(35000);
  });

  it('net worth is finite after setup', () => {
    const g = humanGame();
    for (const p of g.players) expect(Number.isFinite(netWorth(g, p))).toBe(true);
  });
});
