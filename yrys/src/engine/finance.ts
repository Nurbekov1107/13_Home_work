import { BASE, CARS, COMMERCIAL_M2_MULT, HOUSE_M2_MULT, LAND_PER_SOTKA } from './data/base';
import { BUSINESS_BY_ID } from './data/businesses';
import { CAREER_MULT } from './data/professions';
import { rates } from './macro';
import type { Asset, Business, GameState, Loan, LoanKind, Macro, Player } from './types';
import { clamp, feed, log, nextId } from './util';

export function annuity(P: number, r: number, n: number): number {
  if (n <= 0) return P;
  if (r <= 0) return P / n;
  return (P * r) / (1 - Math.pow(1 + r, -n));
}

export function propertyM2Price(m: Macro, a: Pick<Asset, 'kind' | 'location'>): number {
  const loc = a.location ?? 'bishkek';
  const base = BASE.m2[loc] * m.re[loc];
  if (a.kind === 'house') return base * HOUSE_M2_MULT[loc];
  if (a.kind === 'commercial') return base * COMMERCIAL_M2_MULT;
  if (a.kind === 'land') return LAND_PER_SOTKA[loc] * Math.pow(m.re[loc], 1.3);
  return base;
}

export const isProperty = (a: Asset) => a.kind === 'apartment' || a.kind === 'house' || a.kind === 'land' || a.kind === 'commercial' || a.kind === 'newbuild';

/** Mid-market value in current som. */
export function assetValue(m: Macro, a: Asset): number {
  switch (a.kind) {
    case 'apartment': case 'house': case 'commercial': case 'land':
      return a.units * propertyM2Price(m, a) * (a.quality ?? 1);
    case 'newbuild': {
      const v = a.units * propertyM2Price(m, { kind: 'apartment', location: a.location }) * (a.quality ?? 1);
      return a.frozen ? v * 0.35 : v * 0.85;
    }
    case 'gold': return a.units * m.gold * m.fx;
    case 'stocks': return a.units * m.stocks * m.fx;
    case 'crypto': return a.units * m.crypto * m.fx;
    case 'usd': return a.units * m.fx;
    case 'livestock': return a.units * 12000 * m.cpi;
    default: return a.value ?? 0;
  }
}

/** What you get if you sell now. */
export function assetProceeds(g: GameState, a: Asset): number {
  const m = g.macro;
  const v = assetValue(m, a);
  if (isProperty(a)) return v * (1 - BASE.propertyFee) * (m.phase === 'crisis' ? 0.9 : 1);
  if (a.kind === 'gold') return v * (1 - BASE.spreads.gold);
  if (a.kind === 'crypto') return v * (1 - BASE.spreads.crypto);
  if (a.kind === 'stocks') return v * (1 - BASE.spreads.stocks);
  if (a.kind === 'usd') return v * (1 - BASE.spreads.usd);
  if (a.kind === 'car') return v * 0.95;
  if (a.kind === 'livestock') return v * 0.9;
  if (a.kind === 'scam') return 0; // withdrawals handled via events
  if (a.kind === 'startup' || a.kind === 'receivable') return 0; // not liquid
  return v * 0.8;
}

export function bizValue(g: GameState, b: Business): number {
  if (b.closed) return 0;
  const t = BUSINESS_BY_ID[b.type];
  const m = g.macro;
  const phaseMult = { growth: 1, boom: 1.25, slowdown: 0.85, crisis: 0.6 }[m.phase];
  const liq = 0.3 * t.cost * m.cpi * (b.level === 2 ? 1.6 : 1);
  if (t.special === 'it') {
    if ((b.stage ?? 0) === 0) return 0.3 * b.invested;
    return Math.max(liq, Math.max(0, b.lastProfit) * t.multiple * phaseMult);
  }
  if (b.age === 0) return Math.max(liq, 0.7 * b.invested);
  return Math.max(liq, Math.max(0, b.profitAvg ?? b.lastProfit) * t.multiple * phaseMult);
}

export function ownerShare(b: Business, pid: string): number {
  return b.owners.find(o => o.playerId === pid)?.share ?? 0;
}

export function playerBusinesses(g: GameState, pid: string): Business[] {
  return g.businesses.filter(b => !b.closed && b.owners.some(o => o.playerId === pid));
}

export function totalDebt(p: Player): number {
  return p.loans.reduce((s, l) => s + l.principal, 0);
}

export function assetsValue(g: GameState, p: Player): number {
  let v = 0;
  for (const a of p.assets) v += assetValue(g.macro, a);
  for (const b of playerBusinesses(g, p.id)) v += bizValue(g, b) * ownerShare(b, p.id);
  return v;
}

export function netWorth(g: GameState, p: Player): number {
  return p.cash + p.deposit + assetsValue(g, p) - totalDebt(p);
}

export function liquidWealth(g: GameState, p: Player): number {
  let v = p.cash + p.deposit;
  for (const a of p.assets) if (a.kind === 'gold' || a.kind === 'stocks' || a.kind === 'usd' || a.kind === 'crypto') v += assetProceeds(g, a);
  return v;
}

export function rateFor(g: GameState, p: Player, kind: LoanKind): number {
  const r = rates(g.macro) as Record<string, number>;
  let rate = r[kind] ?? r.consumer;
  if (p.flags.bankPerk && kind !== 'gik' && kind !== 'agro') rate -= 0.02;
  if (p.stats.defaults > 0 && kind !== 'gik') rate += 0.03;
  return Math.max(0.01, rate);
}

export function annualPayments(p: Player): number {
  return p.loans.reduce((s, l) => s + l.payment, 0);
}

/** Bank's view of stable annual net income. */
export function creditIncome(g: GameState, p: Player): number {
  const r = p.lastResult?.breakdown;
  if (r) return Math.max(0, r.salary + r.spouse + Math.max(0, r.business) * 0.7 + r.rent + r.side);
  // first year estimate
  return Math.max(0, estimateSalaryNet(g, p) + (p.married && p.spouseWorks ? p.spouseIncome * 12 * 0.8 * g.macro.wageIdx : 0)
    + playerBusinesses(g, p.id).reduce((s, b) => s + Math.max(0, b.lastProfit) * ownerShare(b, p.id), 0) * 0.7);
}

export function estimateSalaryNet(g: GameState, p: Player): number {
  return salaryGross(g, p) * (1 - taxRateFor(p));
}

export function taxRateFor(p: Player): number {
  if (!p.job) return 0;
  if (p.job.employer === 'local') return BASE.salaryTax;
  if (p.job.employer === 'self') return 0.08;
  return 0.1;
}

export function salaryGross(g: GameState, p: Player): number {
  const j = p.job;
  if (!j) return 0;
  const m = g.macro;
  const mult = CAREER_MULT[j.track][Math.max(0, Math.min(4, j.level - 1))];
  let monthly: number;
  switch (j.employer) {
    case 'russia': monthly = j.base * mult * m.rubWage * m.rub; break;
    case 'korea': monthly = j.base * mult * Math.pow(1.03, g.year - 1) * m.fx; break;
    case 'remote': monthly = j.base * mult * Math.pow(1.04, g.year - 1) * m.fx; break;
    default: monthly = j.base * mult * m.wageIdx;
  }
  if (j.track === 'it' && m.flags.itBoom) monthly *= 1.1;
  if (j.track === 'taxi' && !p.assets.some(a => a.kind === 'car')) monthly *= 0.72; // rents a car from a fleet
  const ot = p.plan.overtime ?? 0;
  return monthly * 12 * (j.partTime ? 0.5 : 1) * (1 + (j.employer === 'self' ? 0.12 : 0.1) * ot);
}

export type CreditCheck = { ok: true; rate: number; payment: number } | { ok: false; reason: string };

export function creditCheck(g: GameState, p: Player, kind: LoanKind, amount: number, years: number): CreditCheck {
  if (amount <= 0 || !isFinite(amount)) return { ok: false, reason: 'err.amount' };
  if (p.flags.creditBan && kind !== 'micro') return { ok: false, reason: 'err.creditBan' };
  if (p.flags.collection) return { ok: false, reason: 'err.collection' };
  const rate = rateFor(g, p, kind);
  const payment = annuity(amount, rate, years);
  const inc = creditIncome(g, p);
  const limit = kind === 'micro' ? 0.6 : 0.5;
  if (inc <= 0) return { ok: false, reason: 'err.noIncome' };
  if ((annualPayments(p) + payment) / inc > limit) return { ok: false, reason: 'err.dsr' };
  if (kind === 'consumer' && amount > inc * 1.5) return { ok: false, reason: 'err.tooMuch' };
  if (kind === 'micro' && amount > 500000 * g.macro.cpi) return { ok: false, reason: 'err.tooMuch' };
  return { ok: true, rate, payment };
}

export function addLoan(g: GameState, p: Player, kind: LoanKind, amount: number, rate: number, years: number, extra: Partial<Loan> = {}): Loan {
  const loan: Loan = {
    id: nextId(g, 'L'), kind, principal: Math.round(amount), originalPrincipal: Math.round(amount), rate, yearsLeft: years,
    payment: Math.round(annuity(amount, rate, years)), createdYear: g.year, interestPaid: 0, ...extra,
  };
  p.loans.push(loan);
  return loan;
}

export function repayLoan(g: GameState, p: Player, loan: Loan, amount: number) {
  const pay = Math.min(amount, loan.principal);
  loan.principal -= pay;
  if (loan.kind === 'p2p' && loan.lenderId) {
    const lender = g.players.find(x => x.id === loan.lenderId);
    if (lender) {
      lender.cash += pay;
      const rec = lender.assets.find(a => a.kind === 'receivable' && a.loanId === loan.id);
      if (rec) rec.value = loan.principal;
    }
  }
  if (loan.principal <= 1) {
    p.loans = p.loans.filter(l => l !== loan);
    if (loan.kind === 'p2p' && loan.lenderId) {
      const lender = g.players.find(x => x.id === loan.lenderId);
      if (lender) lender.assets = lender.assets.filter(a => !(a.kind === 'receivable' && a.loanId === loan.id));
    }
  } else {
    loan.payment = Math.round(annuity(loan.principal, loan.rate, loan.yearsLeft));
  }
  return pay;
}

/** Yearly debt service. Returns total paid and interest. */
export function serviceLoans(g: GameState, p: Player): { paid: number; interest: number } {
  let paid = 0, interest = 0;
  for (const l of [...p.loans]) {
    const int = l.principal * l.rate;
    let princ = l.yearsLeft <= 1 ? l.principal : Math.max(0, l.payment - int);
    princ = Math.min(princ, l.principal);
    const pay = int + princ;
    l.principal -= princ;
    l.interestPaid += int;
    l.yearsLeft -= 1;
    paid += pay; interest += int;
    p.stats.interestPaid += int;
    if (l.kind === 'p2p' && l.lenderId) {
      const lender = g.players.find(x => x.id === l.lenderId);
      if (lender) {
        lender.cash += pay;
        (lender.flags as Record<string, number>)._p2pIn = (lender.flags._p2pIn ?? 0) + pay;
        const rec = lender.assets.find(a => a.kind === 'receivable' && a.loanId === l.id);
        if (rec) rec.value = l.principal;
      }
    }
    if (l.principal <= 1 || l.yearsLeft <= 0) {
      p.loans = p.loans.filter(x => x !== l);
      if (l.kind === 'p2p' && l.lenderId) {
        const lender = g.players.find(x => x.id === l.lenderId);
        if (lender) lender.assets = lender.assets.filter(a => !(a.kind === 'receivable' && a.loanId === l.id));
      }
    }
  }
  return { paid, interest };
}

/** P2P default: borrower stops paying. Collateral (if any) moves to the lender. */
export function defaultP2P(g: GameState, borrower: Player, loan: Loan, strategic: boolean) {
  const lender = g.players.find(x => x.id === loan.lenderId);
  borrower.loans = borrower.loans.filter(l => l !== loan);
  if (lender) lender.assets = lender.assets.filter(a => !(a.kind === 'receivable' && a.loanId === loan.id));
  let seized = false;
  if (loan.collateralAssetId && lender) {
    const a = borrower.assets.find(x => x.id === loan.collateralAssetId);
    if (a) {
      borrower.assets = borrower.assets.filter(x => x !== a);
      if (a.isHome) { a.isHome = false; borrower.housing = 'rentFlat'; borrower.homeAssetId = undefined; }
      lender.assets.push(a);
      seized = true;
    }
  }
  borrower.reputation = clamp(borrower.reputation - (strategic ? 20 : 12), 0, 100);
  borrower.stats.p2pDefaults += 1;
  borrower.flags.stigma = 5;
  log(borrower, g.year, seized ? 'log.p2pDefaultSeized' : 'log.p2pDefault', { name: lender?.name ?? '?' }, 'bad');
  if (lender) log(lender, g.year, seized ? 'log.p2pDefaultedOnYouSeized' : 'log.p2pDefaultedOnYou', { name: borrower.name, amount: Math.round(loan.principal) }, 'bad');
  feed(g, 'feed.p2pDefault', { a: borrower.name, b: lender?.name ?? '?' }, borrower.id);
}

/** Cover negative cash: deposit → emergency loan → asset sales → collection debt. */
export function coverDeficit(g: GameState, p: Player): void {
  if (p.cash >= 0) return;
  const fromDep = Math.min(p.deposit, -p.cash);
  p.deposit -= fromDep; p.cash += fromDep;
  if (p.cash >= 0) return;
  const need = Math.round(-p.cash * 1.05);
  const cc = creditCheck(g, p, 'micro', need, 2);
  if (cc.ok) {
    addLoan(g, p, 'emergency', need, rateFor(g, p, 'emergency'), 2);
    p.cash += need;
    log(p, g.year, 'log.emergencyLoan', { amount: need }, 'bad');
    p.decisions.push({ year: g.year, type: 'loan:emergency', amount: need });
    return;
  }
  // forced sales
  const order: Asset['kind'][] = ['usd', 'gold', 'stocks', 'crypto', 'livestock', 'car', 'land', 'commercial', 'apartment', 'newbuild', 'house'];
  for (const kind of order) {
    for (const a of p.assets.filter(x => x.kind === kind && !x.isHome)) {
      if (p.cash >= 0) break;
      const pr = assetProceeds(g, a) * (isProperty(a) ? 0.85 : 1);
      sellAssetRaw(g, p, a, pr);
      log(p, g.year, 'log.forcedSale', { asset: a.kind, amount: Math.round(pr) }, 'bad');
    }
    if (p.cash >= 0) return;
  }
  for (const b of playerBusinesses(g, p.id)) {
    if (p.cash >= 0) break;
    const share = ownerShare(b, p.id);
    const pr = 0.3 * BUSINESS_BY_ID[b.type].cost * g.macro.cpi * share;
    p.cash += pr;
    b.owners = b.owners.filter(o => o.playerId !== p.id);
    if (b.owners.length === 0) b.closed = true; else renormalize(b);
    log(p, g.year, 'log.forcedBizSale', { type: b.type, amount: Math.round(pr) }, 'bad');
  }
  if (p.cash < 0) {
    const home = p.assets.find(a => a.isHome);
    if (home && -p.cash > 300000 * g.macro.cpi) {
      const pr = assetProceeds(g, home) * 0.85;
      sellAssetRaw(g, p, home, pr);
      p.housing = 'rentFlat'; p.homeAssetId = undefined;
      log(p, g.year, 'log.homeLost', { amount: Math.round(pr) }, 'bad');
    }
  }
  if (p.cash < 0) {
    const debt = -p.cash;
    p.cash = 0;
    addLoan(g, p, 'collection', debt, 0, 5);
    p.flags.collection = 5; p.flags.creditBan = 5; p.flags.travelBan = 3;
    p.reputation = clamp(p.reputation - 15, 0, 100);
    p.stress = clamp(p.stress + 20, 0, 100);
    p.stats.defaults += 1;
    log(p, g.year, 'log.bankrupt', { amount: Math.round(debt) }, 'bad');
    feed(g, 'feed.bankrupt', { a: p.name }, p.id);
  }
}

export function renormalize(b: Business) {
  const tot = b.owners.reduce((s, o) => s + o.share, 0);
  if (tot > 0) for (const o of b.owners) o.share = o.share / tot;
}

/** Remove asset, settle linked loan (collateral), add proceeds. */
export function sellAssetRaw(g: GameState, p: Player, a: Asset, proceeds: number) {
  p.assets = p.assets.filter(x => x !== a);
  p.cash += proceeds;
  // Loans secured by this asset must be repaid from proceeds
  for (const l of p.loans.filter(l => l.collateralAssetId === a.id)) {
    const pay = Math.min(l.principal, Math.max(0, p.cash));
    repayLoan(g, p, l, pay);
    if (p.loans.includes(l)) l.collateralAssetId = undefined;
  }
  if (a.isHome) { p.homeAssetId = undefined; if (p.housing === 'own') p.housing = 'rentFlat'; }
}

export function carModel(id?: string) { return CARS.find(c => c.id === id); }
