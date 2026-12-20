import { BASE } from './data/base';
import { BUSINESS_BY_ID } from './data/businesses';
import { assetValue, carModel, ownerShare, playerBusinesses, salaryGross, taxRateFor } from './finance';
import { rates } from './macro';
import type { Asset, Breakdown, GameState, Player } from './types';

export function emptyBreakdown(): Breakdown {
  return { salary: 0, spouse: 0, business: 0, rent: 0, interest: 0, side: 0, p2pIn: 0, other: 0,
    living: 0, housing: 0, kids: 0, loans: 0, car: 0, study: 0, network: 0, abroad: 0, insurance: 0, p2pOut: 0, otherExp: 0,
    income: 0, expenses: 0, passive: 0, net: 0 };
}

export function kidAnnualCost(g: GameState, p: Player): number {
  const m = g.macro;
  let total = 0;
  for (const k of p.kids) {
    const ageMult = k.age < 3 ? 0.9 : k.age < 7 ? 1.0 : k.age < 17 ? 1.1 : 1.3;
    total += BASE.childBase * BASE.childFactor[p.lifestyle] * ageMult * BASE.locCost[p.location] * m.cpi * 12;
    if (k.privateSchool && k.age >= 6 && k.age < 18) total += 150000 * m.cpi;
    if (k.age >= 17 && k.age < 22) {
      if (k.uni === 'local') total += 120000 * m.cpi;
      if (k.uni === 'abroad') total += 1500000 * m.cpi;
    }
  }
  return total;
}

export function rentIncomeGross(g: GameState, a: Asset): number {
  const m = g.macro;
  const loc = a.location ?? 'bishkek';
  const baseVal = a.units * (a.kind === 'land' ? 0 : BASE.m2[loc]) * (a.quality ?? 1) * (a.kind === 'house' ? 1.1 : a.kind === 'commercial' ? 1.35 : 1);
  const y = a.kind === 'commercial' ? BASE.commercialYield : BASE.grossYield[loc];
  return baseVal * y * m.rentIdx;
}

export function housingCost(g: GameState, p: Player): number {
  const m = g.macro;
  switch (p.housing) {
    case 'parents': return BASE.parentsContribution * BASE.locCost[p.location] * m.cpi * 12;
    case 'rentRoom': return BASE.rentRoom[p.location] * m.rentIdx * 12;
    case 'rentFlat': return BASE.rentFlat[p.location] * m.rentIdx * 12;
    case 'own': return BASE.ownerUpkeep * BASE.locCost[p.location] * m.cpi * 12;
  }
}

export function livingCost(g: GameState, p: Player): number {
  const adultsHome = (p.abroad ? 0 : 1) + (p.married ? 1 : 0);
  return adultsHome * BASE.lifestyleAdult[p.lifestyle] * BASE.locCost[p.location] * g.macro.cpi * 12;
}

export function abroadCost(g: GameState, p: Player): number {
  if (!p.abroad) return 0;
  const m = g.macro;
  if (p.abroad === 'russia') return BASE.abroadCost.russia * 12 * (m.rub / BASE.rub) * m.rubWage;
  return BASE.abroadCost.korea * 12 * (m.fx / BASE.fx) * Math.pow(1.03, g.year - 1);
}

export function propertyValueTotal(g: GameState, p: Player): number {
  return p.assets.filter(a => ['apartment', 'house', 'commercial'].includes(a.kind)).reduce((s, a) => s + assetValue(g.macro, a), 0);
}

/**
 * Annual budget. mode 'preview' = expected values for the UI (no randomness).
 * In 'settle' mode the caller supplies realized business profits / vacancy.
 */
export function computeBudget(g: GameState, p: Player, opts: { bizProfit?: Record<string, number>; vacancy?: Record<string, number>; loanPaid?: number; p2pIn?: number } = {}): Breakdown {
  const m = g.macro;
  const b = emptyBreakdown();
  const preview = !opts.bizProfit;
  // Income
  b.salary = salaryGross(g, p) * (1 - taxRateFor(p));
  if (p.married && p.spouseWorks) b.spouse = p.spouseIncome * m.wageIdx * 12 * 0.8;
  let passiveBiz = 0;
  for (const biz of playerBusinesses(g, p.id)) {
    const share = ownerShare(biz, p.id);
    const prof = (opts.bizProfit?.[biz.id] ?? biz.lastProfit) * share;
    b.business += prof;
    const managedByMe = biz.managerId === p.id && !biz.hiredManager;
    if (!managedByMe) passiveBiz += prof;
  }
  for (const a of p.assets) {
    if (a.rented && (a.kind === 'apartment' || a.kind === 'house' || a.kind === 'commercial')) {
      const gross = rentIncomeGross(g, a);
      const vac = opts.vacancy?.[a.id] ?? (a.kind === 'commercial' ? 0.15 : 0.07);
      const collected = gross * (1 - vac);
      b.rent += collected * (1 - BASE.rentTax) - assetValue(m, a) * BASE.maintenance;
    }
    if (a.kind === 'usd') b.interest += a.units * m.fx * BASE.usdRate;
    if (a.kind === 'npcShare') b.side += (a.income ?? 0) * m.cpi;
    if (a.kind === 'livestock') b.side += a.units * 12000 * m.cpi * 0.12; // wool/milk/meat sales
  }
  const r = rates(m).deposit;
  const dep = Math.min(p.depositStart, p.deposit) + 0.5 * Math.max(0, p.deposit - p.depositStart);
  b.interest += dep * r;
  for (const rc of p.recurring) {
    if (rc.expense) b.otherExp += rc.amount * m.cpi; else b.side += rc.amount * m.cpi;
  }
  b.p2pIn = opts.p2pIn ?? 0;
  // Expenses
  b.living = livingCost(g, p);
  b.kids = kidAnnualCost(g, p);
  b.housing = housingCost(g, p);
  b.loans = opts.loanPaid ?? p.loans.reduce((s, l) => s + (l.yearsLeft <= 1 ? l.principal * (1 + l.rate) : l.payment), 0);
  for (const a of p.assets) {
    if (a.kind === 'car') {
      const own = p.job?.track === 'taxi' && a === p.assets.find(x => x.kind === 'car');
      b.car += own ? 0.02 * (a.value ?? 0) : 0.04 * (a.value ?? 0) + 60000 * m.cpi;
    }
  }
  const studyPts = Object.values(p.plan.study).reduce((s, x) => s + (x ?? 0), 0);
  if (p.plan.paidStudy) b.study = studyPts * BASE.studyCost * m.cpi;
  b.network = p.plan.network * BASE.networkCost * m.cpi + BASE.toiBase * m.cpi * (p.reputation / 50);
  b.abroad = abroadCost(g, p);
  if (p.insurance.health) b.insurance += BASE.healthInsurance * m.cpi * (1 + (p.married ? 1 : 0));
  if (p.insurance.property) b.insurance += propertyValueTotal(g, p) * BASE.propertyInsuranceRate;
  b.income = b.salary + b.spouse + b.business + b.rent + b.interest + b.side + b.p2pIn;
  b.expenses = b.living + b.kids + b.housing + b.loans + b.car + b.study + b.network + b.abroad + b.insurance + b.otherExp;
  b.passive = Math.max(0, passiveBiz) + Math.max(0, b.rent) + b.interest + b.p2pIn
    + p.assets.filter(a => a.kind === 'npcShare').reduce((s, a) => s + (a.income ?? 0) * m.cpi, 0);
  b.net = b.income - b.expenses;
  void preview;
  return b;
}

/** Core living costs used for the Freedom ratio (no loan principal, no study). */
export function coreExpenses(b: Breakdown): number {
  return b.living + b.kids + b.housing + b.car + b.insurance + b.network + b.abroad + b.loans * 0.6;
}

// ---------------- Energy ----------------
export function energyCapacity(g: GameState, p: Player): number {
  let cap = BASE.energyBase;
  if (p.health < 45) cap -= 1;
  if (p.health < 25) cap -= 1;
  if (p.stress > 75) cap -= 1;
  const babies = p.kids.filter(k => k.age < 3).length;
  if (babies && !(p.housing === 'parents' || p.lifestyle >= 4 || (p.married && !p.spouseWorks))) cap -= Math.min(2, babies);
  cap += p.eventEnergy;
  return Math.max(4, cap);
}

export function jobEnergy(p: Player): number {
  if (!p.job) return 0;
  return p.job.partTime ? Math.ceil(p.job.energy / 2) : p.job.energy;
}

export function energyUsed(g: GameState, p: Player): number {
  const pl = p.plan;
  let used = jobEnergy(p) + pl.overtime + pl.family + pl.health + pl.network;
  for (const v of Object.values(pl.business)) used += v;
  for (const v of Object.values(pl.study)) used += v ?? 0;
  for (const rc of p.recurring) used += rc.energy;
  return used;
}

export function bizEnergyNeed(type: string) { return BUSINESS_BY_ID[type]?.energy ?? 1; }
export { carModel };
