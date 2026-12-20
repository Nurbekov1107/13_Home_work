import { START_HANDICAP } from './data/professions';
import { coreExpenses } from './budget';
import { GOAL_BY_ID } from './data/goals';
import { assetValue, netWorth, playerBusinesses } from './finance';
import type { FinalPlayerResult, FinalResult, GameState, Pillar, PillarScores, Player } from './types';
import { clamp } from './util';

export const PILLARS: Pillar[] = ['capital', 'freedom', 'health', 'family', 'respect', 'happiness'];

export function pillarScores(g: GameState, p: Player): PillarScores {
  const m = g.macro;
  const nwReal = netWorth(g, p) / m.cpi;
  const gain = nwReal - (p.flags.nwStart ?? 0);
  // Half absolute (0 at no real gain, ~60 at +7M, 100 at +40M in start prices),
  // half relative to the starting household income (how well you used your circumstances)
  const absScore = clamp((100 * Math.log10(1 + Math.max(0, gain) / 5e5)) / Math.log10(81), 0, 100);
  const inc0 = Math.max(250000, p.flags.incStart ?? 500000);
  const relScore = clamp((100 * Math.log10(1 + Math.max(0, gain) / inc0 / 0.7)) / Math.log10(1 + 30 / 0.7), 0, 100);
  const capital = 0.5 * absScore + 0.5 * relScore;
  const last = p.lastResult?.breakdown;
  const cov = last ? last.passive / Math.max(1, coreExpenses(last)) : 0;
  const hist = p.history;
  const avgFree = hist.length ? hist.reduce((s, h) => s + h.energyFree, 0) / hist.length : 0;
  const debt = p.loans.reduce((s, l) => s + l.principal, 0);
  const debtF = debt <= 0 ? 1 : Math.max(0, 1 - debt / Math.max(1, (last?.income ?? 1) * 2));
  const freedom = clamp(60 * Math.pow(Math.min(1, Math.max(0, cov)), 0.6) + 20 * Math.min(1, avgFree / 3) + 20 * debtF, 0, 100);
  const avg = (k: 'happiness' | 'health' | 'family') => (hist.length ? hist.reduce((s, h) => s + h[k], 0) / hist.length : p[k]);
  // Life pillars: blend of whole-life average and final state, mapped so that a typical life ≈ 50
  const lin = (v: number, lo: number, hi: number) => clamp(((v - lo) / (hi - lo)) * 100, 0, 100);
  const health = lin(0.5 * avg('health') + 0.5 * p.health, 55, 100);
  const family = lin(0.5 * avg('family') + 0.5 * p.family, 35, 90);
  const respect = lin(p.reputation, 20, 75);
  const happiness = lin(avg('happiness'), 20, 85);
  return { capital, freedom, health, family, respect, happiness };
}

export function achievements(g: GameState, p: Player): { id: string; done: boolean }[] {
  const goal = p.goal ? GOAL_BY_ID[p.goal] : undefined;
  if (!goal) return [];
  const m = g.macro;
  const hist = p.history;
  const check = (id: string): boolean => {
    switch (id) {
      case 'nw30': return netWorth(g, p) / m.cpi >= 30e6;
      case 'assets3': {
        let n = p.assets.filter(a => a.rented || a.kind === 'npcShare' || a.kind === 'receivable').length + playerBusinesses(g, p.id).length;
        if (p.deposit >= 1e6 * m.cpi) n++;
        n += p.assets.filter(a => (a.kind === 'stocks' || a.kind === 'gold') && assetValue(m, a) >= 5e5 * m.cpi).length;
        return n >= 3;
      }
      case 'noConsumerDebt': return !p.loans.some(l => ['consumer', 'micro', 'emergency', 'car', 'collection'].includes(l.kind));
      case 'fi10': return hist.some(h => h.year <= 10 && h.coverage >= 1);
      case 'freeTime': return hist.length > 0 && hist.reduce((s, h) => s + h.energyFree, 0) / hist.length >= 2;
      case 'debtFree': return p.loans.length === 0;
      case 'ownHome': return p.housing === 'own';
      case 'kids2': return p.kids.length >= 2;
      case 'family75': return p.family >= 75;
      case 'biz2': return !!p.flags.ach_biz2;
      case 'bizProfit': return (p.flags.bizProfitSum ?? 0) >= 3e6;
      case 'bizSale': return !!p.flags.bizSaleProfit;
      case 'rep80': return p.reputation >= 70;
      case 'rep70': return p.reputation >= 70;
      case 'bigToi': return !!p.flags.bigToi;
      case 'helper': return p.stats.helped >= 3;
      case 'health80': return p.health >= 85;
      case 'lowStress': return hist.length > 0 && hist.reduce((s, h) => s + h.stress, 0) / hist.length <= 30;
      case 'noBurnout': return p.stats.burnouts === 0 && !hist.some(h => h.stress > 70);
      case 'abroad3': return (p.flags.abroadTotal ?? 0) >= 2 && !p.abroad;
      case 'homeVillage': return p.assets.some(a => (a.kind === 'house' || a.kind === 'apartment') && (a.location === 'village' || a.location === 'osh'));
      case 'bizHome': return playerBusinesses(g, p.id).some(b => b.location === 'village' || b.location === 'osh');
      case 'donate2m': return p.stats.donated >= 2e6;
      case 'employer': return !!p.flags.ach_employer;
      default: return false;
    }
  };
  return goal.achievements.map(a => ({ id: a.id, done: check(a.id) }));
}

export const ACH_POINTS = 25;

export function finalFor(g: GameState, p: Player): Omit<FinalPlayerResult, 'rank'> {
  const pillars = pillarScores(g, p);
  const goal = p.goal ? GOAL_BY_ID[p.goal] : undefined;
  const weights = { capital: 1, freedom: 1, health: 1, family: 1, respect: 1, happiness: 1 } as PillarScores;
  for (const [k, v] of Object.entries(goal?.weights ?? {})) weights[k as Pillar] += v ?? 0;
  const ach = achievements(g, p);
  let total = 0;
  for (const k of PILLARS) total += pillars[k] * weights[k];
  total += ach.filter(a => a.done).length * ACH_POINTS;
  const handicap = p.profession ? START_HANDICAP[p.profession] ?? 0 : 0;
  total += handicap;
  return { playerId: p.id, pillars, weights, achievements: ach, handicap, total: Math.round(total) };
}

export function finishGame(g: GameState): FinalResult {
  const results = g.players.map(p => finalFor(g, p)).sort((a, b) => b.total - a.total).map((r, i) => ({ ...r, rank: i + 1 }));
  g.final = { results, endedYear: g.year - 1 };
  g.phase = 'finished';
  g.deadline = null;
  return g.final;
}
