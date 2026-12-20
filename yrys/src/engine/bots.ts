import { BASE, CARS } from './data/base';
import { BUSINESS_TYPES, BUSINESS_BY_ID, HIRED_MANAGER_COST } from './data/businesses';
import { rates, sectorMult } from './macro';
import { EVENT_BY_ID } from './data/events';
import { optionOk } from './effects';
import { applyAction, eventCtx } from './actions';
import { computeBudget, energyCapacity, energyUsed, jobEnergy } from './budget';
import { assetValue, creditCheck, liquidWealth, netWorth, playerBusinesses, propertyM2Price, salaryGross, taxRateFor } from './finance';
import { rngFor, type Rng } from './rng';
import type { Business, BotStrategyId, Deal, EnergyPlan, GameState, GoalId, Player, SkillKey } from './types';

export interface BotParams {
  life: number; save: number; risk: number; biz: number; study: Partial<Record<SkillKey, number>>;
  fam: number; health: number; net: number; ot: number; status: number; gamble: number; help: number;
  honest: number; ef: number; home: number; stocks: number; gold: number; crypto: number; re: number; debt: number;
  abroad: number; insure: boolean; prefer: string[]; goals: GoalId[];
}

export const BOT_PARAMS: Record<BotStrategyId, BotParams> = {
  conservative: { life: 2, save: 0.2, risk: 0.1, biz: 0, study: { fin: 1 }, fam: 1, health: 1, net: 0, ot: 0, status: 0, gamble: 0, help: 0.4, honest: 1, ef: 6, home: 0.6, stocks: 0.1, gold: 0.25, crypto: 0, re: 0.3, debt: 0.2, abroad: 0.2, insure: true, prefer: ['teacher', 'gov', 'banker'], goals: ['healthy', 'freedom', 'family'] },
  aggressive: { life: 3, save: 0.25, risk: 0.9, biz: 0.3, study: { fin: 2 }, fam: 0, health: 1, net: 0, ot: 1, status: 0.2, gamble: 0.3, help: 0.2, honest: 0.6, ef: 2, home: 0.3, stocks: 0.45, gold: 0.1, crypto: 0.15, re: 0.7, debt: 0.9, abroad: 0.4, insure: false, prefer: ['banker', 'it', 'trader'], goals: ['capitalist', 'freedom'] },
  entrepreneur: { life: 2, save: 0.3, risk: 0.6, biz: 1, study: { biz: 2 }, fam: 0, health: 1, net: 1, ot: 0, status: 0.1, gamble: 0.1, help: 0.3, honest: 0.7, ef: 3, home: 0.3, stocks: 0.05, gold: 0.05, crypto: 0, re: 0.3, debt: 0.7, abroad: 0.2, insure: false, prefer: ['trader', 'farmer', 'taxi'], goals: ['entrepreneur', 'capitalist'] },
  careerist: { life: 3, save: 0.2, risk: 0.4, biz: 0, study: { prof: 2, lang: 1 }, fam: 0, health: 1, net: 0, ot: 2, status: 0.3, gamble: 0, help: 0.3, honest: 0.8, ef: 3, home: 0.5, stocks: 0.3, gold: 0.1, crypto: 0.05, re: 0.3, debt: 0.4, abroad: 0.3, insure: true, prefer: ['it', 'doctor', 'banker'], goals: ['capitalist', 'freedom'] },
  spender: { life: 4, save: 0, risk: 0.5, biz: 0, study: {}, fam: 1, health: 0, net: 1, ot: 1, status: 1, gamble: 0.3, help: 0.5, honest: 0.6, ef: 0.5, home: 0.4, stocks: 0, gold: 0, crypto: 0.1, re: 0.1, debt: 1, abroad: 0.2, insure: false, prefer: ['it', 'gov', 'trader'], goals: ['respected', 'family'] },
  disciplined: { life: 2, save: 0.35, risk: 0.45, biz: 0.2, study: { fin: 1, prof: 1 }, fam: 1, health: 1, net: 0, ot: 0, status: 0, gamble: 0, help: 0.4, honest: 1, ef: 6, home: 0.6, stocks: 0.35, gold: 0.15, crypto: 0, re: 0.5, debt: 0.4, abroad: 0.3, insure: true, prefer: ['banker', 'it', 'doctor'], goals: ['freedom', 'capitalist', 'healthy'] },
  gambler: { life: 3, save: 0.1, risk: 1, biz: 0.3, study: {}, fam: 0, health: 0, net: 1, ot: 0, status: 0.5, gamble: 1, help: 0.3, honest: 0.4, ef: 0.5, home: 0.1, stocks: 0.2, gold: 0, crypto: 0.6, re: 0.2, debt: 1, abroad: 0.4, insure: false, prefer: ['taxi', 'trader', 'builder'], goals: ['capitalist', 'entrepreneur'] },
  family: { life: 3, save: 0.15, risk: 0.2, biz: 0.1, study: {}, fam: 2, health: 1, net: 0, ot: 0, status: 0.2, gamble: 0, help: 0.8, honest: 1, ef: 4, home: 1, stocks: 0.05, gold: 0.2, crypto: 0, re: 0.2, debt: 0.5, abroad: 0.1, insure: true, prefer: ['gov', 'teacher', 'farmer', 'doctor'], goals: ['family', 'respected'] },
  networker: { life: 3, save: 0.15, risk: 0.5, biz: 0.5, study: { biz: 1 }, fam: 1, health: 0, net: 2, ot: 0, status: 0.6, gamble: 0.1, help: 0.8, honest: 0.4, ef: 2, home: 0.5, stocks: 0, gold: 0.1, crypto: 0, re: 0.3, debt: 0.6, abroad: 0.1, insure: false, prefer: ['gov', 'trader', 'teacher'], goals: ['respected', 'patron', 'entrepreneur'] },
  random: { life: 3, save: 0.1, risk: 0.5, biz: 0.3, study: {}, fam: 1, health: 1, net: 1, ot: 1, status: 0.5, gamble: 0.5, help: 0.5, honest: 0.5, ef: 2, home: 0.5, stocks: 0.2, gold: 0.2, crypto: 0.2, re: 0.2, debt: 0.5, abroad: 0.3, insure: false, prefer: [], goals: [] },
};

export const BOT_IDS = Object.keys(BOT_PARAMS) as BotStrategyId[];

export function botSetup(g: GameState, p: Player) {
  const bp = BOT_PARAMS[p.bot ?? 'random'];
  const r = rngFor(g.seed, 'botsetup', p.slot);
  const prof = p.professionOptions.find(x => bp.prefer.includes(x)) ?? r.pick(p.professionOptions);
  const goal = p.goalOptions.find(x => bp.goals.includes(x)) ?? r.pick(p.goalOptions);
  applyAction(g, p, { t: 'setup', profession: prof, goal });
}

/** Light clone for evaluating an event option without touching the real game. */
function trial(g: GameState, p: Player, fn: (gc: GameState, pc: Player) => void): { dNw: number; pc: Player } {
  const { history, log, decisions, ...rest } = p;
  const pc = structuredClone(rest) as Player;
  pc.history = []; pc.log = []; pc.decisions = [];
  const gc: GameState = { ...g, feed: [], businesses: structuredClone(g.businesses), players: g.players.map(x => (x.id === p.id ? pc : x)), idc: g.idc };
  const before = netWorth(g, p);
  fn(gc, pc);
  void history; void log; void decisions;
  return { dNw: netWorth(gc, pc) - before, pc };
}

function chooseEvents(g: GameState, p: Player, bp: BotParams, r: Rng) {
  const income = Math.max(300000, computeBudget(g, p).income);
  for (const pe of [...p.pending]) {
    const def = EVENT_BY_ID[pe.eventId];
    if (!def) continue;
    let best = def.options[def.options.length - 1].id, bestU = -Infinity;
    for (const opt of def.options) {
      const ctx = eventCtx(g, p, pe.uid, pe.params);
      if (!optionOk(ctx, opt)) continue;
      let u: number;
      if (p.bot === 'random') u = r.next();
      else {
        const t = trial(g, p, (gc, pc) => opt.apply(eventCtx(gc, pc, pe.uid, pe.params)));
        const pc = t.pc;
        const liquid = liquidWealth(g, p);
        const moneyW = liquid < income * 0.25 ? 2.2 : 1;
        u = (t.dNw / income) * 30 * moneyW * (1 - bp.help * 0.5)
          + (pc.reputation - p.reputation) * (0.6 + bp.net * 0.5 + bp.help * 0.5)
          + (pc.family - p.family) * (0.6 + bp.fam * 0.6 + bp.help * 0.4)
          + (pc.health - p.health) * (0.6 + bp.health * 0.4)
          - (pc.stress - p.stress) * 0.5
          + (pc.eventHappy - p.eventHappy) * 0.8
          - (opt.ai?.risk ?? 0) * 25 * (1.2 - bp.risk)
          + (opt.ai?.ethic ?? 0) * 30 * bp.honest
          + (opt.ai?.status ?? 0) * 25 * (bp.status - 0.3)
          + (opt.ai?.risk ?? 0) * 15 * bp.gamble
          + r.normal(0, 3);
        if (opt.recurring && p.bot !== 'spender') u -= (opt.recurring(ctx) * 5 / income) * 30 * moneyW;
        if (pc.married && !p.married) u += 10 + bp.fam * 10;
        if (pc.dating && !p.dating) u += 5 + bp.fam * 5;
      }
      if (u > bestU) { bestU = u; best = opt.id; }
    }
    applyAction(g, p, { t: 'event', uid: pe.uid, option: best });
  }
}

function netSalaryOf(g: GameState, p: Player, o: { base: number; employer: string; track: string; level: number }): number {
  const fake = { ...p, job: { track: o.track, level: o.level, base: o.base, employer: o.employer, energy: 6 }, plan: { ...p.plan, overtime: 0 } } as Player;
  let net = salaryGross(g, fake) * (1 - taxRateFor(fake));
  if (o.employer === 'russia') net -= BASE.abroadCost.russia * 12 * (g.macro.rub / BASE.rub) * g.macro.rubWage;
  if (o.employer === 'korea') net -= BASE.abroadCost.korea * 12 * (g.macro.fx / BASE.fx);
  return net;
}

function chooseJob(g: GameState, p: Player, bp: BotParams, r: Rng) {
  if (p.abroad && (p.abroadYears >= 3 + Math.round(bp.abroad * 3) || p.family < 28)) {
    applyAction(g, p, { t: 'returnHome' });
  }
  const cur = p.job ? netSalaryOf(g, p, { ...p.job, level: p.job.level }) : 0;
  let best: { id: string; v: number } | null = null;
  for (const o of p.jobOffers) {
    const abroad = o.employer === 'russia' || o.employer === 'korea';
    if (abroad && (r.next() > bp.abroad || (p.married && bp.fam >= 2))) continue;
    if (o.needsMove && bp.fam >= 2) continue;
    const v = netSalaryOf(g, p, o) - (o.cost ?? 0) / 3;
    const hasBiz = playerBusinesses(g, p.id).some(b => b.managerId === p.id && !b.hiredManager);
    if (!p.job && hasBiz && bp.biz > 0.6) continue;
    if (v > cur * 1.15 + 20000 && (!best || v > best.v)) best = { id: o.id, v };
  }
  if (best) applyAction(g, p, { t: 'acceptJob', offerId: best.id });
}

function estimate(g: GameState, p: Player, trueValue: number, flags: string[], key: string): number {
  const r = rngFor(g.seed, 'est', p.slot, key);
  const sigma = Math.max(0.05, 0.25 - 0.05 * p.skills.fin);
  let est = trueValue * (1 + r.normal(0, sigma));
  if (flags.length && p.skills.fin >= 3) est *= 0.75;
  return est;
}

const SAVE_TARGET: Partial<Record<BotStrategyId, number>> = {
  disciplined: 0.18, conservative: 0.14, careerist: 0.08, entrepreneur: 0.1, aggressive: 0.1, family: 0.04, networker: 0.04, gambler: 0.02, spender: 0, random: 0,
};

function finance(g: GameState, p: Player, bp: BotParams, r: Rng) {
  const m = g.macro;
  const b = computeBudget(g, p);
  const monthly = Math.max(20000, b.expenses / 12);
  const ef = monthly * bp.ef;
  // Lifestyle
  let life = p.bot === 'random' ? r.int(1, 4) : bp.life;
  if (bp.status >= 1 && netWorth(g, p) > 15e6 * m.cpi) life = 5;
  // Highest affordable level that keeps the strategy's savings target
  const target = SAVE_TARGET[p.bot ?? 'random'] ?? 0.05;
  const liquid0 = p.cash + p.deposit;
  const orig = p.lifestyle;
  let pick = 1;
  for (let lv = 1; lv <= life; lv++) {
    p.lifestyle = lv;
    const bb = computeBudget(g, p);
    const ok = bb.net >= target * bb.income || (p.bot === 'spender' && liquid0 > monthly * 2 && bb.net > -0.15 * bb.income);
    if (ok) pick = lv;
  }
  p.lifestyle = orig;
  if (p.bot === 'random') pick = Math.max(pick, Math.min(life, pick + 1));
  applyAction(g, p, { t: 'lifestyle', level: pick });
  // Insurance (only with a real surplus)
  const b2 = computeBudget(g, p);
  const insCost = 30000 * m.cpi * (1 + (p.married ? 1 : 0));
  const canInsure = b2.net - (p.insurance.health ? 0 : insCost) > 0.04 * b2.income && liquid0 > monthly;
  if (bp.insure && canInsure) applyAction(g, p, { t: 'insurance', health: true, property: p.assets.some(a => ['apartment', 'house', 'commercial'].includes(a.kind)) });
  else if (p.insurance.health && !canInsure) applyAction(g, p, { t: 'insurance', health: false, property: p.insurance.property });
  // Repay expensive debt
  for (const l of [...p.loans].sort((a, c) => c.rate - a.rate)) {
    if (l.rate < 0.16 && bp.debt > 0.5) break;
    if (l.kind === 'p2p' || l.kind === 'collection') continue;
    const spare = p.cash + p.deposit - ef;
    if (spare <= 0) break;
    if (p.cash < spare) applyAction(g, p, { t: 'withdraw', amount: Math.min(p.deposit, spare - p.cash) });
    applyAction(g, p, { t: 'repay', loanId: l.id, amount: Math.min(l.principal, spare) });
  }
  // Home
  const homeLoc = p.location;
  if (p.housing !== 'own' && r.next() < bp.home && homeLoc !== 'village') {
    const size = bp.fam >= 2 || p.kids.length >= 2 ? 65 : 40;
    const price = size * propertyM2Price(m, { kind: 'apartment', location: homeLoc }) * (1 + BASE.propertyFee);
    const avail = p.cash + p.deposit - monthly * 2;
    const gikOk = !p.assets.some(a => a.kind === 'apartment' || a.kind === 'house') && (p.flags.publicSector || b.income < 1200000 * m.cpi);
    const down = gikOk ? price * 0.12 : price * 0.25;
    if (avail >= down) {
      if (p.cash < down) applyAction(g, p, { t: 'withdraw', amount: Math.min(p.deposit, down - p.cash + 1) });
      const res = applyAction(g, p, { t: 'buyProperty', kind: 'apartment', location: homeLoc, size, finance: gikOk ? 'gik' : 'mortgage', down: Math.min(p.cash, Math.max(down, avail * 0.6)), asHome: true });
      if (!res.ok && gikOk && res.error !== 'err.gikQueue') applyAction(g, p, { t: 'buyProperty', kind: 'apartment', location: homeLoc, size, finance: 'mortgage', down: Math.min(p.cash, price * 0.3), asHome: true });
    }
  } else if (p.housing !== 'own' && homeLoc === 'village' && r.next() < bp.home * 0.5) {
    const price = 120 * propertyM2Price(m, { kind: 'house', location: 'village' }) * (1 + BASE.propertyFee);
    if (p.cash + p.deposit > price * 0.35) {
      if (p.cash < price * 0.3) applyAction(g, p, { t: 'withdraw', amount: Math.min(p.deposit, price * 0.3 - p.cash + 1) });
      applyAction(g, p, { t: 'buyProperty', kind: 'house', location: 'village', size: 120, finance: 'mortgage', down: Math.min(p.cash, price * 0.3), asHome: true });
    }
  }
  // Business: exit losers, then maybe open a new one
  for (const b of playerBusinesses(g, p.id)) {
    if (b.managerId !== p.id || b.age < 2) continue;
    if (b.lastProfit < 0 && (b.lossYears >= 2 || (b.cumProfit < -0.4 * b.invested && p.bot !== 'gambler'))) {
      applyAction(g, p, { t: 'sellBusiness', bizId: b.id });
    }
  }
  if (r.next() < bp.biz && playerBusinesses(g, p.id).length < 1 + Math.round(bp.biz * 2)) {
    const liquid = p.cash + p.deposit - ef;
    const freeE = energyCapacity(g, p) - jobEnergy(p) - energyUsedByBiz(g, p) - 1;
    const salary = p.job ? netSalaryOf(g, p, p.job) : 0;
    const hurdle = rates(m).deposit + 0.06 - bp.risk * 0.05;
    let best: { t: (typeof BUSINESS_TYPES)[number]; mode: 'self' | 'quit' | 'hired'; score: number } | null = null;
    for (const t of BUSINESS_TYPES) {
      if (!t.locs.includes(p.location) || t.cost * m.cpi * 0.55 > liquid || t.cost > 10e6) continue;
      if (t.special === 'it' && p.skills.prof < 3) continue;
      const cost = t.cost * m.cpi;
      const est = (mode: 'self' | 'hired') => expectedBizProfit(g, p, t.id, mode) * (1 + r.normal(0, Math.max(0.05, 0.3 - 0.06 * p.skills.biz)));
      const modes: { mode: 'self' | 'quit' | 'hired'; profit: number }[] = [{ mode: 'hired', profit: est('hired') }];
      if (freeE >= t.energy) modes.push({ mode: 'self', profit: est('self') });
      else if (p.job && bp.biz >= 0.8) modes.push({ mode: 'quit', profit: est('self') - salary });
      for (const md of modes) {
        const score = md.profit / cost;
        if (score > hurdle && (!best || score > best.score)) best = { t, mode: md.mode, score };
      }
    }
    if (p.bot === 'random' && !best && r.chance(0.3)) {
      const opts = BUSINESS_TYPES.filter(t => t.locs.includes(p.location) && t.cost * m.cpi * 0.55 <= liquid && !t.special && t.cost < 10e6);
      if (opts.length) best = { t: r.pick(opts), mode: 'hired', score: 0 };
    }
    if (best) {
      const t = best.t;
      const cost = t.cost * m.cpi;
      const loan = Math.min(cost * 0.45, Math.max(0, cost - (p.cash + p.deposit - ef)) + (bp.debt > 0.6 ? cost * 0.2 : 0));
      const needCash = cost - loan;
      if (p.cash < needCash) applyAction(g, p, { t: 'withdraw', amount: Math.min(p.deposit, needCash - p.cash + 1) });
      let res = applyAction(g, p, { t: 'openBusiness', type: t.id, location: p.location, loan: Math.round(loan) });
      if (!res.ok && loan > 0 && p.cash >= cost) res = applyAction(g, p, { t: 'openBusiness', type: t.id, location: p.location, loan: 0 });
      if (res.ok) {
        const nb = g.businesses[g.businesses.length - 1];
        if (best.mode === 'hired') applyAction(g, p, { t: 'bizManage', bizId: nb.id, hiredManager: true });
        if (best.mode === 'quit') applyAction(g, p, { t: 'quitJob' });
      }
    }
  }
  // Rental property
  if (r.next() < bp.re * 0.6) {
    const loc = r.chance(0.7) ? 'bishkek' : 'osh';
    const price = 40 * propertyM2Price(m, { kind: 'apartment', location: loc }) * (1 + BASE.propertyFee);
    const liquid = p.cash + p.deposit - ef;
    const useMortgage = bp.debt >= 0.6;
    const need = useMortgage ? price * 0.3 : price;
    if (liquid >= need) {
      if (p.cash < need) applyAction(g, p, { t: 'withdraw', amount: Math.min(p.deposit, need - p.cash + 1) });
      const before = p.assets.length;
      applyAction(g, p, { t: 'buyProperty', kind: 'apartment', location: loc, size: 40, finance: useMortgage ? 'mortgage' : 'cash', down: Math.round(need), asHome: false });
      if (p.assets.length > before) applyAction(g, p, { t: 'rentOut', assetId: p.assets[p.assets.length - 1].id, value: true });
    }
  }
  // Rent out non-home properties
  for (const a of p.assets) if (['apartment', 'house', 'commercial'].includes(a.kind) && !a.isHome && !a.rented) applyAction(g, p, { t: 'rentOut', assetId: a.id, value: true });
  // Status car
  if (bp.status >= 0.6 && !p.assets.some(a => a.kind === 'car' && (a.model === 'camry' || a.model === 'lexus')) && r.next() < bp.status * 0.5) {
    const car = netWorth(g, p) > 20e6 * m.cpi ? CARS[3] : CARS[1];
    const price = car.price * m.cpi;
    if (p.cash + p.deposit > price * 0.25) {
      if (p.cash < price * 0.2) applyAction(g, p, { t: 'withdraw', amount: Math.min(p.deposit, price * 0.2 - p.cash + 1) });
      applyAction(g, p, { t: 'buyCar', model: car.id, finance: 'loan', down: Math.round(Math.min(p.cash, price * 0.2)) });
    }
  }
  // Consumer credit for spenders
  if (bp.debt >= 1 && bp.save === 0 && p.cash < monthly * 2) {
    const amt = Math.round(b.income * 0.3);
    if (amt > 50000 && creditCheck(g, p, 'consumer', amt, 3).ok) applyAction(g, p, { t: 'loan', kind: 'consumer', amount: amt, years: 3 });
  }
  // Private offers
  for (const o of p.privateOffers) {
    if (o.resolved) continue;
    const est = estimate(g, p, o.trueValue, o.redFlags, o.id);
    const isRecurring = o.hidden?.asset === 'recurring';
    if (isRecurring) {
      if (energyCapacity(g, p) - energyUsed(g, p) >= 1 && bp.fam < 2) applyAction(g, p, { t: 'buyOffer', offerId: o.id });
      continue;
    }
    if (o.hidden?.corrupt && r.next() > 1 - (1 - bp.honest) * 0.8) continue;
    if (o.hidden?.corrupt && bp.honest >= 0.8) continue;
    if (est > o.price * (1.1 - bp.risk * 0.1) && p.cash + p.deposit - ef >= o.price) {
      if (p.cash < o.price) applyAction(g, p, { t: 'withdraw', amount: Math.min(p.deposit, o.price - p.cash + 1) });
      applyAction(g, p, { t: 'buyOffer', offerId: o.id });
    }
  }
  // Auctions
  for (const au of g.auctions.filter(a => a.year === g.year && !a.resolved)) {
    if (au.hidden?.asset === 'business' && bp.biz < 0.3) continue;
    const est = estimate(g, p, au.trueValue, au.redFlags, au.id);
    const avail = p.cash + p.deposit - ef;
    if (est > au.price * 1.05 && avail >= au.price) {
      const bid = Math.round(Math.min(avail, Math.max(au.price, est * r.range(0.78, 0.94))));
      if (p.cash < bid) applyAction(g, p, { t: 'withdraw', amount: Math.min(p.deposit, bid - p.cash + 1) });
      applyAction(g, p, { t: 'bid', auctionId: au.id, amount: bid });
    }
  }
  // Investments of surplus
  const surplus = p.cash + p.deposit - ef;
  if (surplus > 50000) {
    const alloc = { stocks: bp.stocks, gold: bp.gold, crypto: bp.crypto };
    if (p.bot === 'random') { alloc.stocks = r.next() * 0.3; alloc.gold = r.next() * 0.3; alloc.crypto = r.next() * 0.3; }
    const investable = surplus * 0.5;
    for (const [k, w] of Object.entries(alloc) as ['stocks' | 'gold' | 'crypto', number][]) {
      const amt = Math.round(investable * w);
      if (amt < 30000) continue;
      if (k === 'stocks' && p.skills.fin < 1) continue;
      if (p.cash < amt) applyAction(g, p, { t: 'withdraw', amount: Math.min(p.deposit, amt - p.cash + 1) });
      applyAction(g, p, { t: 'buyInstrument', kind: k, amount: Math.min(amt, Math.floor(p.cash)) });
    }
  }
  // Keep cash buffer, deposit the rest
  const keep = Math.min(p.cash, monthly * 1.5);
  if (p.cash - keep > 1000) applyAction(g, p, { t: 'deposit', amount: Math.floor(p.cash - keep) });
  // Pyramid withdrawal for cautious bots
  for (const a of p.assets.filter(x => x.kind === 'scam')) if (bp.gamble < 0.6 && (a.age ?? 0) >= 1) applyAction(g, p, { t: 'sellAsset', assetId: a.id });
  // Donations
  if (p.goal === 'patron' && p.cash + p.deposit > ef + 400000 * m.cpi) {
    if (p.cash < 300000 * m.cpi) applyAction(g, p, { t: 'withdraw', amount: Math.min(p.deposit, 300000 * m.cpi) });
    applyAction(g, p, { t: 'donate', amount: Math.round(Math.min(p.cash, 300000 * m.cpi)), cause: 'school' });
  }
}

function energyUsedByBiz(g: GameState, p: Player): number {
  return playerBusinesses(g, p.id).filter(b => b.managerId === p.id && !b.hiredManager).reduce((s, b) => s + BUSINESS_BY_ID[b.type].energy, 0);
}

/** Rough expected yearly profit (current prices) of a business type for this owner. Uses only public parameters. */
export function expectedBizProfit(g: GameState, p: Player, typeId: string, mode: 'self' | 'hired', energy?: number, existing?: Business): number {
  const t = BUSINESS_BY_ID[typeId];
  const m = g.macro;
  if (t.special === 'it') return mode === 'self' ? 0.35 * t.cost * m.cpi : -0.2 * t.cost * m.cpi;
  const skill = p.skills.biz;
  let q = mode === 'hired' ? 0.8 + 0.03 * (skill - t.minBiz) : 0.5 + 0.45 * Math.min(1, (energy ?? t.energy) / t.energy) + 0.07 * (skill - t.minBiz);
  if (mode === 'self' && t.extraSkill && p.skills[t.extraSkill.skill] < t.extraSkill.level) q -= 0.08 * (t.extraSkill.level - p.skills[t.extraSkill.skill]);
  q = Math.max(0.25, Math.min(1.25, q));
  const rivals = g.businesses.filter(x => x !== existing && !x.closed && x.type === typeId && x.location === (existing?.location ?? p.location) && !x.owners.some(o => o.playerId === p.id)).length;
  const comp = 1 / (1 + 0.22 * rivals);
  const demand = Math.pow(Math.min(1.05, m.demand), t.beta) * sectorMult(m, typeId) * (p.location === 'village' ? 0.7 : p.location === 'osh' ? 0.9 : 1);
  const lv = existing?.level === 2 ? 1.8 : 1, lvF = existing?.level === 2 ? 1.6 : 1;
  const rev = t.rev * 12 * lv * q * comp * demand * m.cpi;
  return rev * (1 - t.varCost - t.tax) - t.fixed * 12 * lvF * m.cpi - (mode === 'hired' ? HIRED_MANAGER_COST * 12 * m.cpi : 0);
}

function planEnergy(g: GameState, p: Player, bp: BotParams, r: Rng) {
  const cap = energyCapacity(g, p);
  const plan: EnergyPlan = { overtime: 0, business: {}, study: {}, paidStudy: false, family: 0, health: 0, network: 0 };
  let free = cap - jobEnergy(p) - p.recurring.reduce((s, x) => s + x.energy, 0);
  const mine = playerBusinesses(g, p.id);
  for (const b of mine) {
    const t = BUSINESS_BY_ID[b.type];
    if (b.managerId !== p.id) continue;
    if (b.hiredManager) {
      // take management back if we have the time and it pays
      if (free >= t.energy + 1 && expectedBizProfit(g, p, b.type, 'self', t.energy, b) > expectedBizProfit(g, p, b.type, 'hired', 0, b)) {
        applyAction(g, p, { t: 'bizManage', bizId: b.id, hiredManager: false });
        plan.business[b.id] = t.energy; free -= t.energy;
      }
      continue;
    }
    const e = Math.max(0, Math.min(t.energy, free - 1));
    if (e < t.energy && expectedBizProfit(g, p, b.type, 'hired', 0, b) > expectedBizProfit(g, p, b.type, 'self', e, b)) {
      applyAction(g, p, { t: 'bizManage', bizId: b.id, hiredManager: true });
      continue;
    }
    plan.business[b.id] = e; free -= e;
  }
  const add = (k: 'family' | 'health' | 'network' | 'overtime', n: number) => { const v = Math.max(0, Math.min(n, free)); plan[k] += v; free -= v; };
  if (p.health < 60) add('health', 1);
  if (p.stress > 65) add('health', 1);
  if (p.bot === 'random') {
    while (free > 0) { const k = r.pick(['family', 'health', 'network', 'overtime', 'study'] as const); if (k === 'study') { plan.study.prof = (plan.study.prof ?? 0) + 1; free--; } else if (k === 'overtime' && !p.job) free--; else add(k, 1); }
  } else {
    add('family', bp.fam);
    if (bp.health) add('health', Math.max(0, bp.health - plan.health));
    for (const [k, v] of Object.entries(bp.study) as [SkillKey, number][]) {
      if (p.skills[k] >= 5) continue;
      const n = Math.min(v, free); if (n > 0) { plan.study[k] = n; free -= n; }
    }
    if (Object.keys(plan.study).length && p.cash > 200000 * g.macro.cpi && bp.save >= 0.2) plan.paidStudy = true;
    add('network', bp.net);
    if (p.job) add('overtime', Math.min(2, bp.ot));
    if (p.family < 45 && free > 0) add('family', 1);
  }
  applyAction(g, p, { t: 'plan', plan });
}

export function runBot(g: GameState, p: Player) {
  const bp = BOT_PARAMS[p.bot ?? 'random'];
  const r = rngFor(g.seed, 'bot', p.slot, g.year);
  chooseEvents(g, p, bp, r);
  chooseJob(g, p, bp, r);
  if (p.bot !== 'random' || r.chance(0.7)) finance(g, p, bp, r);
  planEnergy(g, p, bp, r);
  if (p.married && bp.fam < 1 && p.kids.length >= 2) applyAction(g, p, { t: 'wantsKids', value: false });
  if (!p.married || bp.fam >= 1) applyAction(g, p, { t: 'wantsKids', value: p.kids.length < (bp.fam >= 2 ? 4 : 2) });
  p.ready = true;
}

/** Bots answer P2P offers with a simple value check. */
export function botRespondDeal(g: GameState, bot: Player, d: Deal): boolean {
  const from = g.players.find(x => x.id === d.from);
  if (!from) return false;
  const bp = BOT_PARAMS[bot.bot ?? 'random'];
  const valueOf = (owner: Player, s: Deal['give']) => {
    let v = s.cash ?? 0;
    for (const id of s.assetIds ?? []) { const a = owner.assets.find(x => x.id === id); if (a) v += assetValue(g.macro, a); }
    for (const bs of s.bizShares ?? []) { const b = g.businesses.find(x => x.id === bs.bizId); if (b) v += Math.max(0, b.lastProfit) * 2.5 * bs.share; }
    return v;
  };
  if (d.kind === 'gift') return true;
  if (d.kind === 'loan') {
    // bot is borrower: accept cheap money if it has a use for it
    return (d.loan?.rate ?? 1) < 0.12 && bp.debt >= 0.4;
  }
  const getV = valueOf(from, d.give), giveV = valueOf(bot, d.get);
  const trust = from.reputation / 100;
  return getV >= giveV * (1.08 - 0.05 * trust) && (d.get.cash ?? 0) <= bot.cash;
}
