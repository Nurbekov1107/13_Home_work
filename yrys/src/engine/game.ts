import { GOALS } from './data/goals';
import { PROFESSIONS } from './data/professions';
import { applyAction, executeDeal } from './actions';
import { BOT_IDS, botRespondDeal, botSetup, runBot } from './bots';
import { netWorth } from './finance';
import { computeBudget } from './budget';
import { initMacro } from './macro';
import { blankPlayer } from './player';
import { buildReport, type BenchResult, type PlayerReport } from './report';
import { resolveYear, startYear } from './resolve';
import { rngFor } from './rng';
import { finalFor, finishGame } from './scoring';
import type { Action, ActionResult, BotStrategyId, GameConfig, GameState, Player } from './types';

export const BOT_NAMES = ['Айбек', 'Айгүл', 'Бакыт', 'Нурлан', 'Жылдыз', 'Азамат', 'Эрлан', 'Динара', 'Талант', 'Чолпон', 'Мирлан', 'Гүлнара'];

export const DEFAULT_CONFIG: GameConfig = { years: 15, timerSec: 0, maxPlayers: 6, fillBots: 0, lang: 'ru', allowP2P: true };

export function createGame(o: { id: string; code: string; seed: string; hostId: string; hostName: string; config?: Partial<GameConfig>; now: number }): GameState {
  const config = { ...DEFAULT_CONFIG, ...(o.config ?? {}) };
  config.years = Math.max(3, Math.min(30, Math.round(config.years)));
  config.maxPlayers = Math.max(1, Math.min(8, Math.round(config.maxPlayers)));
  config.timerSec = Math.max(0, Math.min(1800, Math.round(config.timerSec)));
  config.fillBots = Math.max(0, Math.min(7, Math.round(config.fillBots)));
  const g: GameState = {
    id: o.id, code: o.code, seed: o.seed, version: 1, config, phase: 'lobby', year: 0, macro: initMacro(o.seed), macroHistory: [],
    players: [], businesses: [], auctions: [], deals: [], chat: [], feed: [], hostId: o.hostId, createdAt: o.now, updatedAt: o.now, deadline: null, idc: 0,
  };
  g.players.push(blankPlayer(o.hostId, 0, o.hostName, false));
  return g;
}

export function addHuman(g: GameState, id: string, name: string): ActionResult {
  if (g.players.find(p => p.id === id)) return { ok: true };
  if (g.phase !== 'lobby') return { ok: false, error: 'err.started' };
  if (g.players.length >= g.config.maxPlayers) return { ok: false, error: 'err.full' };
  g.players.push(blankPlayer(id, nextSlot(g), name, false));
  return { ok: true };
}

function nextSlot(g: GameState) { let s = 0; while (g.players.some(p => p.slot === s)) s++; return s; }

export function addBot(g: GameState, strategy?: BotStrategyId): ActionResult {
  if (g.phase !== 'lobby') return { ok: false, error: 'err.started' };
  if (g.players.length >= 8) return { ok: false, error: 'err.full' };
  const slot = nextSlot(g);
  const r = rngFor(g.seed, 'botname', slot);
  const strat = strategy ?? r.pick(BOT_IDS.filter(b => b !== 'random'));
  const used = new Set(g.players.map(p => p.name));
  const name = BOT_NAMES.find(n => !used.has(n)) ?? `Бот ${slot}`;
  g.players.push(blankPlayer(`bot${slot}_${g.seed.slice(0, 4)}`, slot, name, true, strat));
  return { ok: true };
}

export function removePlayer(g: GameState, id: string): ActionResult {
  if (g.phase !== 'lobby') return { ok: false, error: 'err.started' };
  if (id === g.hostId) return { ok: false, error: 'err.bad' };
  g.players = g.players.filter(p => p.id !== id);
  return { ok: true };
}

export function startGame(g: GameState, now: number): ActionResult {
  if (g.phase !== 'lobby') return { ok: false, error: 'err.started' };
  for (let i = 0; i < g.config.fillBots && g.players.length < 8; i++) addBot(g);
  const r = rngFor(g.seed, 'setup');
  const profDeck = r.shuffle(PROFESSIONS.map(p => p.id));
  const goalDeck = r.shuffle(GOALS.map(x => x.id));
  g.players.forEach((p, i) => {
    p.professionOptions = [0, 1, 2].map(k => profDeck[(i * 3 + k) % profDeck.length]);
    if (new Set(p.professionOptions).size < 3) p.professionOptions = profDeck.slice(0, 3);
    p.goalOptions = [goalDeck[(i * 2) % goalDeck.length], goalDeck[(i * 2 + 1) % goalDeck.length]];
  });
  g.phase = 'setup';
  for (const p of g.players) if (p.isBot) botSetup(g, p);
  maybeBegin(g, now);
  return { ok: true };
}

function maybeBegin(g: GameState, now: number) {
  if (g.phase !== 'setup' || !g.players.every(p => p.setupDone)) return;
  g.phase = 'year';
  g.year = 1;
  for (const p of g.players) { p.flags.nwStart = netWorth(g, p); p.flags.incStart = computeBudget(g, p).income; }
  beginYear(g, now);
}

function beginYear(g: GameState, now: number) {
  startYear(g, now);
  for (const p of g.players) if (p.isBot) runBot(g, p);
}

export function act(g: GameState, pid: string, action: Action, now: number): ActionResult {
  const p = g.players.find(x => x.id === pid);
  if (!p) return { ok: false, error: 'err.notInGame' };
  g.updatedAt = now;
  const res = applyAction(g, p, action);
  if (res.ok) {
    if (action.t === 'setup') maybeBegin(g, now);
    if (action.t === 'deal' && res.info?.dealId) {
      const d = g.deals.find(x => x.id === res.info!.dealId);
      const to = d && g.players.find(x => x.id === d.to);
      if (d && to?.isBot) { if (botRespondDeal(g, to, d)) executeDeal(g, d); else d.status = 'rejected'; }
    }
    checkAdvance(g, now);
  }
  return res;
}

export function checkAdvance(g: GameState, now: number): boolean {
  if (g.phase !== 'year') return false;
  if (!g.players.every(p => p.ready || (!p.isBot && !p.connected && g.config.timerSec === 0 && false))) return false;
  advance(g, now);
  return true;
}

export function advance(g: GameState, now: number, reports = true) {
  resolveYear(g, now);
  if (g.year > g.config.years) {
    finishGame(g);
    if (reports) buildAllReports(g);
  } else beginYear(g, now);
  g.updatedAt = now;
}

/** Called periodically by the server. Returns true if state changed. */
export function tick(g: GameState, now: number): boolean {
  if (g.phase === 'year' && g.deadline && now >= g.deadline) {
    for (const p of g.players) p.ready = true;
    advance(g, now);
    return true;
  }
  return false;
}

// ---------- Reports & benchmarks ----------
export interface ReportsBag { [pid: string]: PlayerReport }

export function simulateSolo(seed: string, years: number, slot: number, profession: string, goal: Player['goal'], strategy: BotStrategyId): BenchResult {
  const g = createGame({ id: 'bench', code: 'BENCH', seed, hostId: 'h', hostName: 'h', config: { years }, now: 0 });
  g.players = [];
  const p: Player = { ...blankPlayerSafe(slot, strategy) };
  g.players.push(p);
  g.hostId = p.id;
  g.phase = 'setup';
  p.professionOptions = [profession];
  p.goalOptions = [goal ?? 'freedom'];
  applyAction(g, p, { t: 'setup', profession, goal: goal ?? 'freedom' });
  maybeBegin(g, 0);
  while ((g.phase as string) === 'year') advance(g, 0, false);
  const r = finalFor(g, p);
  return { strategy, total: r.total, pillars: r.pillars, nwReal: Math.round(netWorth(g, p) / g.macro.cpi) };
}

function blankPlayerSafe(slot: number, strategy: BotStrategyId): Player {
  return blankPlayer('bench' + slot, slot, 'bench', true, strategy);
}

export function buildAllReports(g: GameState) {
  const reports: ReportsBag = {};
  for (const p of g.players) {
    if (!p.profession) continue;
    const bench: BenchResult[] = (['disciplined', 'conservative', 'spender'] as BotStrategyId[]).map(s => {
      try { return simulateSolo(g.seed, g.config.years, p.slot, p.profession!, p.goal, s); } catch { return null; }
    }).filter((x): x is BenchResult => !!x);
    reports[p.id] = buildReport(g, p, bench);
  }
  (g.final as unknown as { reports: ReportsBag }).reports = reports;
}

export { finishGame };
