import { coreExpenses, energyCapacity, energyUsed } from './budget';
import { annualPayments, playerBusinesses } from './finance';
import type { Breakdown, GameState, Player } from './types';
import { clamp } from './util';

/** Annual update of health, stress, family, reputation; returns happiness. */
export function updateStats(g: GameState, p: Player, b: Breakdown): { happiness: number; free: number; deltas: Record<string, number> } {
  const before = { health: p.health, stress: p.stress, family: p.family, reputation: p.reputation };
  const cap = energyCapacity(g, p);
  const used = energyUsed(g, p);
  const free = Math.max(0, cap - used);
  const over = Math.max(0, used - cap);
  const pl = p.plan;
  const rest = free;
  const income = Math.max(1, b.income);
  const dsr = annualPayments(p) / income;
  const buffer = (p.cash + p.deposit) / Math.max(1, b.expenses / 12);
  const kidsSmall = p.kids.filter(k => k.age < 6).length;
  const bizLoss = playerBusinesses(g, p.id).some(x => x.lastProfit < 0);
  const ownHome = p.housing === 'own';

  // Stress (level, mean-reverting toward a target set by life conditions)
  let stressT = 22
    + 7 * over + 3.5 * pl.overtime
    + 45 * Math.max(0, dsr - 0.3)
    + (buffer < 3 ? 8 : 0) + (buffer < 1 ? 6 : 0)
    + (!p.job && !playerBusinesses(g, p.id).length && p.age < 60 ? 15 : 0)
    + (p.abroad ? 10 : 0) + (bizLoss ? 8 : 0) + kidsSmall * 2.5
    + (p.housing === 'parents' && p.married ? 5 : 0)
    + (p.lifestyle < p.lifestyleRef - 0.5 ? 8 : 0)
    + (p.flags.collection ? 15 : 0)
    - 5 * pl.health - 3.5 * pl.family - 3 * rest;
  stressT = clamp(stressT, 0, 100);
  p.stress = clamp(0.45 * p.stress + 0.55 * stressT, 0, 100);

  // Health
  const ageDecay = 0.4 + (p.age - 25) * 0.045;
  let dh = -ageDecay - 0.14 * Math.max(0, p.stress - 45) + 3.2 * pl.health + 0.8 * rest - 2 * over - 1.2 * pl.overtime
    + (p.lifestyle === 1 ? -1 : p.lifestyle >= 4 ? 1 : 0) + (p.abroad ? -2 : 0) + (p.job?.track === 'construction' ? -0.7 : 0);
  if (p.health > 85) dh = Math.min(dh, 0.5);
  p.health = clamp(p.health + dh, 0, 100);

  // Family / close relationships
  let famT = 48 + 7 * pl.family + (p.married ? 6 : 0) + Math.min(3, p.kids.length) * 3 + (ownHome ? 6 : 0)
    - 0.25 * Math.max(0, p.stress - 50) - (p.abroad ? (p.married ? 28 : 10) : 0) - 3 * over
    + (p.lifestyle >= 3 ? 2 : 0) - (p.lifestyle === 1 ? 3 : 0) - (p.housing === 'parents' && p.married ? 4 : 0)
    - (b.net < 0 ? 4 : 0);
  famT = clamp(famT, 0, 100);
  p.family = clamp(0.6 * p.family + 0.4 * famT, 0, 100);

  // Reputation (decays toward a level set by visible standing)
  const status = (p.lifestyle - 2) * 3 + p.assets.filter(a => a.kind === 'car').length * 2 + (ownHome ? 3 : 0);
  let repT = 32 + 6 * pl.network + playerBusinesses(g, p.id).length * 4 + ((p.job?.level ?? 0) >= 4 ? 5 : 0) + status
    + Math.min(10, p.stats.helped * 1.5) + Math.min(10, p.stats.donated / (300000 * g.macro.cpi)) - (p.flags.stigma ? 12 : 0) - (p.flags.collection ? 10 : 0);
  repT = clamp(repT, 0, 100);
  p.reputation = clamp(0.75 * p.reputation + 0.25 * repT, 0, 100);

  // Happiness (yearly, 0..100)
  const diff = p.lifestyle - p.lifestyleRef;
  const ls = (diff >= 0 ? 6 * diff : 12 * diff) + [0, -5, -1, 0, 3, 5][p.lifestyle];
  p.lifestyleRef += 0.5 * (p.lifestyle - p.lifestyleRef);
  const housingT = p.housing === 'own' ? 5 : p.housing === 'rentFlat' ? 0 : p.housing === 'rentRoom' ? -2 : p.married ? -5 : -1;
  const cov = b.passive / Math.max(1, coreExpenses(b));
  const freedomT = 8 * Math.min(1, cov) + 1 * free;
  const jobT = (!p.job && !playerBusinesses(g, p.id).length ? -8 : 0) + (p.abroad ? -6 : 0) + ((p.job?.level ?? 0) >= 3 ? 2 : 0);
  let h = 50 + 0.22 * (p.health - 60) - 0.3 * (p.stress - 40) + 0.22 * (p.family - 50) + ls + housingT + freedomT + jobT + p.eventHappy;
  h = clamp(h, 0, 100);
  p.happiness = h;
  const deltas = {
    health: p.health - before.health, stress: p.stress - before.stress, family: p.family - before.family, reputation: p.reputation - before.reputation,
  };
  return { happiness: h, free, deltas };
}

export function skillThreshold(level: number) { return 2 * (level + 1); }

export function applyXp(p: Player) {
  for (const k of ['prof', 'biz', 'fin', 'lang'] as const) {
    while (p.skills[k] < 5 && p.xp[k] >= skillThreshold(p.skills[k])) {
      p.xp[k] -= skillThreshold(p.skills[k]);
      p.skills[k] += 1;
    }
  }
}
