import { BASE, START_YEAR } from './data/base';
import { NEWS, type MacroDelta } from './data/news';
import { rngFor, type Rng } from './rng';
import type { GameState, LocationId, Macro, MacroSnapshot, Phase } from './types';
import { clamp } from './util';

export const PHASES: Phase[] = ['growth', 'boom', 'slowdown', 'crisis'];

export const TRANSITION: Record<Phase, Record<Phase, number>> = {
  growth: { growth: 0.55, boom: 0.2, slowdown: 0.2, crisis: 0.05 },
  boom: { growth: 0.2, boom: 0.3, slowdown: 0.38, crisis: 0.12 },
  slowdown: { growth: 0.4, boom: 0.05, slowdown: 0.3, crisis: 0.25 },
  crisis: { growth: 0.5, boom: 0, slowdown: 0.32, crisis: 0.18 },
};

export const PHASE_PARAMS: Record<Phase, { infl: number; wage: number; fx: number; re: number; demand: number; layoff: number }> = {
  // fx = real depreciation on top of the inflation differential
  growth: { infl: 0.06, wage: 0.1, fx: -0.01, re: 0.09, demand: 1.0, layoff: 1.0 },
  boom: { infl: 0.085, wage: 0.14, fx: -0.025, re: 0.15, demand: 1.15, layoff: 0.7 },
  slowdown: { infl: 0.065, wage: 0.065, fx: 0.015, re: 0.03, demand: 0.9, layoff: 1.3 },
  crisis: { infl: 0.11, wage: 0.035, fx: 0.05, re: -0.07, demand: 0.75, layoff: 2.2 },
};

export const US_INFL = 1.025;
/** Real exchange rate vs start (1 = parity; >1 = som cheaper in real terms). */
export function realFx(m: Macro): number { return (m.fx / BASE.fx) / (m.cpi / (m.usCpi ?? 1)); }

const RE_BETA: Record<LocationId, number> = { bishkek: 1, osh: 0.85, village: 0.55 };

function rollPhase(from: Phase, rng: Rng): Phase {
  const t = TRANSITION[from];
  return rng.weighted(PHASES, ph => t[ph]) ?? 'growth';
}

export function initMacro(seed: string): Macro {
  const r = rngFor(seed, 'macro', 0);
  const phase: Phase = r.chance(0.5) ? 'boom' : 'growth';
  return {
    year: START_YEAR,
    phase,
    nextPhase: rollPhase(phase, r),
    inflation: BASE.inflation,
    policyRate: BASE.policyRate,
    cpi: 1, usCpi: 1, wageIdx: 1, rubWage: 1,
    fx: BASE.fx, rub: BASE.rub,
    re: { bishkek: 1, osh: 1, village: 1 },
    rentIdx: 1, gold: 1, stocks: 1, crypto: 1,
    demand: PHASE_PARAMS[phase].demand,
    layoffMult: PHASE_PARAMS[phase].layoff,
    news: [],
    flags: {},
    reDemand: { bishkek: 0, osh: 0, village: 0 },
  };
}

export function snapshotMacro(m: Macro): MacroSnapshot {
  return {
    year: m.year, phase: m.phase, inflation: m.inflation, policyRate: m.policyRate, cpi: m.cpi, fx: m.fx, rub: m.rub,
    re: m.re.bishkek, gold: m.gold, stocks: m.stocks, crypto: m.crypto, wageIdx: m.wageIdx, news: m.news.map(n => n.id),
  };
}

/** Advance macro from year N to N+1. Returns realized changes (for logs & assets). */
export function stepMacro(g: GameState): { infl: number; reChange: Record<LocationId, number>; fxChange: number } {
  const m = g.macro;
  const r = rngFor(g.seed, 'macro', g.year);
  const cur = PHASE_PARAMS[m.phase];
  const nextPh = m.nextPhase;
  const nxt = PHASE_PARAMS[nextPh];
  const mix = (k: keyof typeof cur) => 0.4 * cur[k] + 0.6 * nxt[k];

  const d: MacroDelta = {
    infl: mix('infl') + r.normal(0, 0.015),
    wage: mix('wage') + r.normal(0, 0.02),
    fx: mix('fx') + r.normal(0, 0.02) - 0.2 * Math.log(realFx(m)),
    rub: r.normal(0, 0.06),
    rubWage: 0.06 + r.normal(0, 0.02),
    re: { bishkek: 0, osh: 0, village: 0 },
    gold: r.normal(0.04, 0.14) + (nextPh === 'crisis' ? 0.06 : 0),
    stocks: r.normal(0.075, 0.15),
    crypto: r.normal(0.05, 0.55),
    demand: 0, layoff: 0, sector: {}, flags: {},
  };
  for (const loc of ['bishkek', 'osh', 'village'] as LocationId[]) {
    // nominal = inflation + location beta × real phase component
    d.re[loc] = d.infl + (mix('re') - mix('infl')) * RE_BETA[loc] + r.normal(0, 0.04) + m.reDemand[loc];
  }

  // News shocks (max 3 per year)
  const flagsForP = { ...m.flags, year: g.year };
  const news: { id: string }[] = [];
  for (const n of r.shuffle([...NEWS])) {
    if (news.length >= 3) break;
    if (n.once && m.flags['once:' + n.id]) continue;
    if (r.chance(n.p(nextPh, flagsForP))) {
      n.apply(d, r);
      news.push({ id: n.id });
      if (n.once) m.flags['once:' + n.id] = 1;
    }
  }

  // Decay lasting flags
  for (const k of Object.keys(m.flags)) {
    if (k.startsWith('once:') || k.startsWith('perm')) continue;
    if (k.startsWith('sec:')) { m.flags[k] = 1 + (m.flags[k] - 1) * 0.4; if (Math.abs(m.flags[k] - 1) < 0.03) delete m.flags[k]; continue; }
    m.flags[k] = m.flags[k] - 1;
    if (m.flags[k] <= 0) delete m.flags[k];
  }
  for (const [k, v] of Object.entries(d.flags)) {
    if (k.startsWith('perm')) m.flags[k] = (m.flags[k] ?? 1) * v;
    else if (k === 'publicRaise') m.flags.publicRaise = v;
    else m.flags[k] = v;
  }
  for (const [k, v] of Object.entries(d.sector)) m.flags['sec:' + k] = (m.flags['sec:' + k] ?? 1) * v;

  const infl = clamp(d.infl, -0.01, 0.4);
  m.cpi *= 1 + infl;
  m.usCpi *= US_INFL;
  m.wageIdx *= 1 + clamp(d.wage, -0.05, 0.4);
  m.rubWage *= 1 + d.rubWage;
  // Nominal FX follows the inflation differential (PPP) plus real shocks
  m.fx *= (1 + clamp(d.fx, -0.12, 0.5)) * (1 + infl) / US_INFL;
  m.rub = Math.max(0.4, m.rub * (1 + d.rub));
  const reChange = { bishkek: 0, osh: 0, village: 0 } as Record<LocationId, number>;
  for (const loc of ['bishkek', 'osh', 'village'] as LocationId[]) {
    const ch = clamp(d.re[loc], -0.35, 0.45);
    reChange[loc] = ch;
    m.re[loc] *= 1 + ch;
  }
  m.rentIdx *= 1 + clamp(0.6 * d.wage + 0.3 * reChange.bishkek, -0.15, 0.3);
  m.gold *= Math.max(0.3, 1 + d.gold);
  m.stocks *= Math.max(0.3, 1 + d.stocks);
  m.crypto *= Math.max(0.05, 1 + d.crypto);
  m.policyRate = clamp(0.5 * m.policyRate + 0.5 * (0.03 + 0.95 * infl), 0.05, 0.24);
  m.inflation = infl;
  m.phase = nextPh;
  m.nextPhase = rollPhase(nextPh, r);
  m.demand = clamp(PHASE_PARAMS[nextPh].demand + d.demand, 0.4, 1.4);
  m.layoffMult = PHASE_PARAMS[nextPh].layoff + d.layoff;
  m.news = news;
  m.year += 1;
  m.reDemand = { bishkek: 0, osh: 0, village: 0 };
  return { infl, reChange, fxChange: d.fx };
}

// ---- Rates offered by banks (derived from policy rate) ----
export function rates(m: Macro) {
  const p = m.policyRate;
  return {
    deposit: p + 0.015,
    consumer: p + 0.1,
    car: p + 0.08,
    business: p + 0.06,
    mortgage: p + 0.05,
    gik: 0.1,
    micro: p + 0.22,
    agro: 0.08,
    emergency: p + 0.24,
  };
}

/** Phase forecast visible to a player; precision grows with Finance skill. */
export function forecast(g: GameState, slot: number, fin: number): Record<Phase, number> | null {
  if (fin < 1) return null;
  const m = g.macro;
  const base = TRANSITION[m.phase];
  const r = rngFor(g.seed, 'forecast', slot, g.year);
  const truthW = fin >= 4 ? 0.75 : fin >= 3 ? 0.5 : fin >= 2 ? 0.25 : 0.1;
  const noiseW = fin >= 2 ? 0.1 : 0.25;
  const out = {} as Record<Phase, number>;
  let tot = 0;
  for (const ph of PHASES) {
    const v = (1 - truthW) * base[ph] + truthW * (ph === m.nextPhase ? 1 : 0) + noiseW * r.next() * 0.3;
    out[ph] = v; tot += v;
  }
  for (const ph of PHASES) out[ph] = Math.round((out[ph] / tot) * 100) / 100;
  return out;
}

export function sectorMult(m: Macro, type: string): number {
  let v = m.flags['sec:' + type] ?? 1;
  if (type === 'minimarket' && m.flags.permMinimarket) v *= m.flags.permMinimarket;
  return v;
}
