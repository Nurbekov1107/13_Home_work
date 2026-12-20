import { addBot, advance, createGame, startGame } from '../engine/game';
import { netWorth } from '../engine/finance';
import type { BotStrategyId, GameState } from '../engine/types';
import { BOT_IDS } from '../engine/bots';

export interface PlayerRow {
  game: number; seed: string; strategy: BotStrategyId; profession: string; goal: string; nPlayers: number;
  total: number; rank: number; pillars: Record<string, number>; achievements: number;
  nwStartReal: number; nwEndReal: number; gainReal: number; minNwReal: number; minNwYear: number;
  bankrupt: boolean; emergency: number; forced: number; homeLost: boolean; burnouts: number; divorced: boolean;
  scamLost: number; interestPaid: number; statusSpent: number; abroadYears: number; bizOwned: number; bizEver: number;
  kids: number; married: boolean; health: number; reputation: number; lifestyle: number; housing: string; unemployed: number;
  coverage: number;
}
export interface BizRow { type: string; age: number; closed: boolean; roi: number; hired: boolean; strategy: string }
export interface GameRow { biz: BizRow[]; game: number; seed: string; nPlayers: number; crisis: number; boom: number; inflAvg: number; fxRatio: number; reRealRatio: number; cpi: number; news: Record<string, number>; ms: number }

export function playGame(i: number, opts: { years?: number; players?: number; strategies?: BotStrategyId[]; seedPrefix?: string } = {}) {
  const seed = `${opts.seedPrefix ?? 'sim'}-${i}`;
  const t0 = Date.now();
  const g = createGame({ id: 'g' + i, code: 'SIM', seed, hostId: 'x', hostName: 'x', config: { years: opts.years ?? 15 }, now: 0 });
  g.players = [];
  const n = opts.players ?? 4 + (i % 3);
  const strats = opts.strategies ?? Array.from({ length: n }, (_, k) => BOT_IDS[(i * 7 + k * 3) % BOT_IDS.length]);
  for (const s of strats) addBot(g, s);
  g.hostId = g.players[0].id;
  startGame(g, 0);
  const minNw: Record<string, [number, number]> = {};
  while (g.phase === 'year') {
    for (const p of g.players) { const v = netWorth(g, p) / g.macro.cpi; if (!minNw[p.id] || v < minNw[p.id][0]) minNw[p.id] = [v, g.year]; }
    advance(g, 0, false);
  }
  return collect(g, i, seed, minNw, Date.now() - t0);
}

function collect(g: GameState, i: number, seed: string, minNw: Record<string, [number, number]>, ms: number) {
  const res = g.final!.results;
  const sorted = [...res].sort((a, b) => b.total - a.total);
  const rows: PlayerRow[] = g.players.map(p => {
    const r = res.find(x => x.playerId === p.id)!;
    const has = (k: string) => p.log.some(l => l.key === k);
    const nwEnd = netWorth(g, p) / g.macro.cpi;
    const last = p.history[p.history.length - 1];
    return {
      game: i, seed, strategy: p.bot!, profession: p.profession!, goal: p.goal!, nPlayers: g.players.length,
      total: r.total, rank: sorted.findIndex(x => x.playerId === p.id) + 1, pillars: r.pillars as unknown as Record<string, number>, achievements: r.achievements.filter(a => a.done).length,
      nwStartReal: p.flags.nwStart ?? 0, nwEndReal: nwEnd, gainReal: nwEnd - (p.flags.nwStart ?? 0), minNwReal: minNw[p.id]?.[0] ?? 0, minNwYear: minNw[p.id]?.[1] ?? 0,
      bankrupt: has('log.bankrupt'), emergency: p.decisions.filter(d => d.type === 'loan:emergency').length, forced: p.log.filter(l => l.key === 'log.forcedSale' || l.key === 'log.forcedBizSale').length,
      homeLost: has('log.homeLost'), burnouts: p.stats.burnouts, divorced: has('log.divorce'), scamLost: p.stats.scamLost / g.macro.cpi, interestPaid: p.stats.interestPaid / g.macro.cpi,
      statusSpent: p.stats.statusSpent / g.macro.cpi, abroadYears: p.flags.abroadTotal ?? 0,
      bizOwned: g.businesses.filter(b => !b.closed && b.owners.some(o => o.playerId === p.id)).length,
      bizEver: g.businesses.filter(b => b.owners.some(o => o.playerId === p.id)).length,
      kids: p.kids.length, married: p.married, health: p.health, reputation: p.reputation, lifestyle: p.lifestyle, housing: p.housing,
      unemployed: p.stats.yearsUnemployed, coverage: last?.coverage ?? 0,
    };
  });
  const mh = g.macroHistory;
  const news: Record<string, number> = {};
  for (const h of mh) for (const n of h.news) news[n] = (news[n] ?? 0) + 1;
  const biz: BizRow[] = g.businesses.filter(b => b.openedYear > 0).map(b => ({ type: b.type, age: b.age, closed: !!b.closed, roi: b.invested > 0 ? b.cumProfit / b.invested / Math.max(1, b.age) : 0, hired: b.hiredManager, strategy: g.players.find(p => p.id === b.owners[0]?.playerId)?.bot ?? '?' }));
  const game: GameRow = {
    biz,
    game: i, seed, nPlayers: g.players.length, crisis: mh.filter(h => h.phase === 'crisis').length, boom: mh.filter(h => h.phase === 'boom').length,
    inflAvg: mh.reduce((s, h) => s + h.inflation, 0) / Math.max(1, mh.length), fxRatio: g.macro.fx / 87.5, reRealRatio: g.macro.re.bishkek / g.macro.cpi, cpi: g.macro.cpi, news, ms,
  };
  return { rows, game };
}
