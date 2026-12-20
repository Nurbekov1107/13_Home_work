import { assetValue, netWorth } from './finance';
import type { BotStrategyId, GameState, Player, PillarScores } from './types';

export interface BenchResult { strategy: BotStrategyId; total: number; pillars: PillarScores; nwReal: number }
export interface ReportItem { key: string; year: number; amount: number; alt?: number }
export interface PlayerReport {
  playerId: string;
  style: string;
  savingsRate: number;
  maxDsr: number;
  interestPaid: number;
  consumerInterestShare: number;
  riskyShare: number;
  riskyChoices: number;
  statusSpent: number;
  scamLost: number;
  dealsDone: number;
  p2pDefaults: number;
  helped: number;
  incomeMix: Record<string, number>;
  investments: { kind: string; cost: number; value: number; roi: number; depositAlt: number }[];
  mistakes: ReportItem[];
  best: ReportItem[];
  whatIf: ReportItem[];
  missed: { tpl: string; year: number; price: number; trueValue: number }[];
  benchmarks: BenchResult[];
  insights: string[];
}

/** Growth factor of 1 som put on a som deposit from `fromYear` until the end of the game. */
function depositGrowth(g: GameState, fromYear: number): number {
  let f = 1;
  for (const h of g.macroHistory) if (h.year - 2026 >= fromYear) f *= 1 + h.policyRate + 0.015;
  // macroHistory year = calendar of the *next* year snapshot; approximate with available entries
  return f;
}

export function buildReport(g: GameState, p: Player, bench: BenchResult[]): PlayerReport {
  const h = p.history;
  const totalIncome = h.reduce((s, x) => s + x.income, 0);
  const totalExp = h.reduce((s, x) => s + x.expenses, 0);
  const savingsRate = totalIncome > 0 ? (totalIncome - totalExp) / totalIncome : 0;
  const maxDsr = Math.max(0, ...h.map(x => (x.income > 0 ? 0 : 0)));
  const consumerKinds = ['loan:consumer', 'loan:micro', 'loan:emergency', 'loan:car'];
  const consumerBorrowed = p.decisions.filter(d => consumerKinds.some(k => d.type.startsWith(k))).reduce((s, d) => s + d.amount, 0);
  const riskyChoices = p.decisions.filter(d => /pyramid|crypto|startup|npcShare|kickback|bribe|newbuild|micro/.test(d.type)).length;
  const risky = p.history.length ? p.assets.filter(a => ['crypto', 'stocks', 'scam', 'startup', 'npcShare', 'newbuild', 'land'].includes(a.kind)).length / Math.max(1, p.assets.length) : 0;

  // Investments by kind
  const byKind: Record<string, { cost: number; sold: number; firstYear: number; alt: number }> = {};
  for (const d of p.decisions) {
    const m1 = /^(buy|invest|auction|offer):([a-zA-Z_]+)/.exec(d.type);
    const m2 = /^sell:([a-zA-Z_]+)/.exec(d.type);
    if (m1) {
      const k = m1[1] === 'auction' || m1[1] === 'offer' ? m1[1] : m1[2];
      if (k === 'car') continue;
      byKind[k] = byKind[k] ?? { cost: 0, sold: 0, firstYear: d.year, alt: 0 };
      byKind[k].cost += d.amount;
      byKind[k].alt += d.amount * depositGrowth(g, d.year);
    } else if (m2) {
      const k = m2[1];
      byKind[k] = byKind[k] ?? { cost: 0, sold: 0, firstYear: d.year, alt: 0 };
      byKind[k].sold += d.amount;
    }
  }
  const curByKind: Record<string, number> = {};
  for (const a of p.assets) curByKind[a.kind] = (curByKind[a.kind] ?? 0) + (a.value ?? 0);
  const investments = Object.entries(byKind).filter(([, v]) => v.cost > 0).map(([kind, v]) => {
    const mapKind = kind === 'pyramid' ? 'scam' : kind;
    const asset = p.assets.filter(a => a.kind === mapKind);
    const curVal = asset.reduce((s, a) => s + valueOf(g, a), 0);
    const value = curVal + v.sold;
    return { kind, cost: Math.round(v.cost), value: Math.round(value), roi: v.cost > 0 ? (value - v.cost) / v.cost : 0, depositAlt: Math.round(v.alt) };
  });

  const mistakes: ReportItem[] = [];
  for (const d of p.decisions) {
    if (d.type.startsWith('loss:')) mistakes.push({ key: d.type, year: d.year, amount: d.amount });
    if (d.type.startsWith('loan:emergency')) mistakes.push({ key: d.type, year: d.year, amount: d.amount * 0.35 });
    if (d.type.startsWith('consume:')) mistakes.push({ key: d.type, year: d.year, amount: d.amount * 0.2 });
  }
  for (const l of p.log) if (l.key === 'log.forcedSale' || l.key === 'log.homeLost') mistakes.push({ key: l.key, year: l.year, amount: Number(l.params?.amount ?? 0) * 0.15 });
  if (p.stats.interestPaid > 0 && consumerBorrowed > 0) mistakes.push({ key: 'consumerInterest', year: 0, amount: Math.round(consumerBorrowed * 0.25) });
  mistakes.sort((a, b) => b.amount - a.amount);

  const best: ReportItem[] = [];
  for (const d of p.decisions) {
    if (d.type === 'result:startup' && d.amount > 0) best.push({ key: d.type, year: d.year, amount: d.amount });
    if (d.type === 'career:promotion') best.push({ key: d.type, year: d.year, amount: 0 });
    if (d.type.startsWith('sell:biz') && d.amount > 0) best.push({ key: d.type, year: d.year, amount: d.amount });
  }
  for (const inv of investments) if (inv.value - inv.depositAlt > 100000) best.push({ key: 'invest:' + inv.kind, year: 0, amount: inv.value - inv.depositAlt });
  for (const au of g.auctions) if (au.winnerId === p.id) { const bid = au.bids?.[p.id] ?? 0; if (au.trueValue > bid) best.push({ key: 'auction:' + au.template, year: au.year, amount: au.trueValue - bid }); else mistakes.push({ key: 'winnersCurse:' + au.template, year: au.year, amount: bid - au.trueValue }); }
  best.sort((a, b) => b.amount - a.amount);

  // What-if: money spent on status/consumption put on deposit instead
  const whatIf: ReportItem[] = p.decisions
    .filter(d => /^buy:car|^consume:|^event:wedding:lavish|^event:own_toi:big|^event:status_car|^invest:pyramid|^event:installment/.test(d.type) && d.amount > 0)
    .map(d => ({ key: d.type, year: d.year, amount: d.amount, alt: Math.round(d.amount * depositGrowth(g, d.year)) }))
    .sort((a, b) => (b.alt ?? 0) - (a.alt ?? 0)).slice(0, 4);

  const missed = g.auctions.filter(a => a.resolved && !(a.bids && a.bids[p.id]) && a.trueValue > a.price * 1.2)
    .map(a => ({ tpl: a.template, year: a.year, price: a.price, trueValue: Math.round(a.trueValue) })).slice(0, 4);

  const last = p.lastResult?.breakdown;
  const incomeMix: Record<string, number> = last ? { salary: last.salary + last.spouse, business: last.business, rent: last.rent, interest: last.interest, side: last.side + last.p2pIn } : {};

  const insights: string[] = [];
  if (savingsRate < 0.05) insights.push('saveFirst');
  if (p.decisions.some(d => d.type.startsWith('loan:emergency'))) insights.push('emergencyFund');
  if (consumerBorrowed > totalIncome * 0.1) insights.push('consumerDebt');
  if (p.stats.scamLost > 0 || p.decisions.some(d => d.type === 'invest:pyramid')) insights.push('scam');
  if (p.stats.statusSpent > totalIncome * 0.15) insights.push('hedonic');
  if (h.length > 2 && h[h.length - 1].health < h[0].health - 20) insights.push('health');
  if (p.family < 40) insights.push('family');
  if (investments.some(i => i.kind === 'deposit') || (p.deposit > netWorth(g, p) * 0.6)) insights.push('inflation');
  if (g.businesses.some(b => b.owners.some(o => o.playerId === p.id) && b.cumProfit < 0)) insights.push('bizNotPassive');
  if (bench.some(b => b.strategy === 'disciplined' && b.total > (g.final?.results.find(r => r.playerId === p.id)?.total ?? 0))) insights.push('benchmark');
  if (p.stats.helped >= 3) insights.push('helpBalance');
  if (!insights.length) insights.push('wellDone');

  const style = savingsRate > 0.25 && risky < 0.3 ? 'saver' : risky > 0.4 ? 'risky' : p.stats.statusSpent > totalIncome * 0.15 ? 'status' : g.businesses.some(b => b.owners.some(o => o.playerId === p.id)) ? 'builder' : p.stats.helped >= 3 ? 'social' : 'balanced';

  return {
    playerId: p.id, style, savingsRate, maxDsr, interestPaid: Math.round(p.stats.interestPaid), consumerInterestShare: totalIncome > 0 ? consumerBorrowed / totalIncome : 0,
    riskyShare: risky, riskyChoices, statusSpent: Math.round(p.stats.statusSpent), scamLost: Math.round(p.stats.scamLost), dealsDone: p.stats.dealsDone, p2pDefaults: p.stats.p2pDefaults, helped: p.stats.helped,
    incomeMix, investments, mistakes: mistakes.slice(0, 5), best: best.slice(0, 5), whatIf, missed, benchmarks: bench, insights,
  };
}

function valueOf(g: GameState, a: Player['assets'][number]) { return assetValue(g.macro, a); }
