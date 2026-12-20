import { BASE, CARS, PROPERTY_SIZES } from './data/base';
import { BUSINESS_TYPES } from './data/businesses';
import { EVENT_BY_ID } from './data/events';
import { optionOk } from './effects';
import { eventCtx } from './actions';
import { computeBudget, coreExpenses, energyCapacity, energyUsed } from './budget';
import { assetProceeds, assetValue, bizValue, creditIncome, netWorth, ownerShare, propertyM2Price, annualPayments, salaryGross } from './finance';
import { applyProfession } from './player';
import { forecast, rates } from './macro';
import { rngFor } from './rng';
import type { PlayerReport } from './report';
import type { Asset, Business, GameState, JobOffer, Opportunity, Player } from './types';

export interface PublicPlayer {
  id: string; name: string; avatar: number; isBot: boolean; connected: boolean; ready: boolean; setupDone: boolean;
  profession?: string; age: number; location: string; lifestyle: number; housing: string; married: boolean; kids: number;
  reputation: number; abroad: string | null; job: { track: string; level: number } | null;
  visible: { id: string; kind: string; location?: string; units: number; model?: string }[];
  businesses: string[];
}

export interface EventView { uid: string; eventId: string; params: Record<string, number | string>; options: { id: string; cost: number; available: boolean; showFin: boolean }[] }
export interface OfferView { id: string; template: string; kind: 'auction' | 'private'; params: Record<string, number | string>; price: number; redFlags: string[]; estimate?: [number, number]; myBid?: number; resolved?: boolean; winnerId?: string; winBid?: number; year: number; trueValue?: number }

function offerView(g: GameState, p: Player, o: Opportunity, reveal = false): OfferView {
  const fin = p.skills.fin;
  const v: OfferView = { id: o.id, template: o.template, kind: o.kind, params: o.params, price: o.price, redFlags: fin >= 3 || reveal ? o.redFlags : [], year: o.year, resolved: o.resolved };
  if (fin >= 2 || reveal) {
    const r = rngFor(g.seed, 'estview', p.slot, o.id);
    const center = o.trueValue * (1 + r.normal(0, reveal ? 0 : 0.1));
    const w = reveal ? 0 : 0.35 - 0.07 * fin;
    v.estimate = [Math.round(center * (1 - w) / 1000) * 1000, Math.round(center * (1 + w) / 1000) * 1000];
  }
  if (o.kind === 'auction') {
    v.myBid = o.bids?.[p.id];
    if (o.resolved) { v.winnerId = o.winnerId; v.winBid = o.winnerId ? o.bids?.[o.winnerId] : undefined; }
  }
  if (reveal) v.trueValue = Math.round(o.trueValue);
  return v;
}

export function publicPlayer(g: GameState, p: Player): PublicPlayer {
  return {
    id: p.id, name: p.name, avatar: p.avatar, isBot: p.isBot, connected: p.connected, ready: p.ready, setupDone: p.setupDone,
    profession: p.profession, age: p.age, location: p.location, lifestyle: p.lifestyle, housing: p.housing, married: p.married, kids: p.kids.length,
    reputation: Math.round(p.reputation), abroad: p.abroad, job: p.job ? { track: p.job.track, level: p.job.level } : null,
    visible: p.assets.filter(a => ['apartment', 'house', 'commercial', 'land', 'car', 'livestock'].includes(a.kind)).map(a => ({ id: a.id, kind: a.kind, location: a.location, units: Math.round(a.units), model: a.model })),
    businesses: g.businesses.filter(b => !b.closed && b.owners.some(o => o.playerId === p.id)).map(b => b.id),
  };
}

function assetView(g: GameState, a: Asset) {
  const { multiple: _hidden, ...pub } = a; // pre-rolled startup outcome stays secret
  return { ...pub, valueNow: Math.round(assetValue(g.macro, a)), proceeds: Math.round(assetProceeds(g, a)) };
}

function bizView(g: GameState, b: Business, pid: string) {
  const mine = b.owners.some(o => o.playerId === pid);
  return {
    id: b.id, type: b.type, location: b.location, owners: b.owners, managerId: b.managerId, level: b.level, age: b.age, closed: !!b.closed,
    ...(mine || g.phase === 'finished' ? { hiredManager: b.hiredManager, gray: b.gray, lastRevenue: Math.round(b.lastRevenue), lastProfit: Math.round(b.lastProfit), cumProfit: Math.round(b.cumProfit), invested: Math.round(b.invested), quality: Math.round(b.quality * 100) / 100, value: Math.round(bizValue(g, b)), myShare: ownerShare(b, pid), stage: b.stage } : {}),
  };
}

export function viewFor(g: GameState, pid: string) {
  const p = g.players.find(x => x.id === pid);
  const m = g.macro;
  const finished = g.phase === 'finished';
  const base = {
    id: g.id, code: g.code, phase: g.phase, year: g.year, years: g.config.years, calendarYear: m.year, deadline: g.deadline, hostId: g.hostId, you: pid,
    config: g.config, updatedAt: g.updatedAt,
    macro: { year: m.year, phase: m.phase, inflation: m.inflation, policyRate: m.policyRate, cpi: m.cpi, wageIdx: m.wageIdx, fx: m.fx, rub: m.rub, re: m.re, rentIdx: m.rentIdx, gold: m.gold, stocks: m.stocks, crypto: m.crypto, demand: m.demand, news: m.news, flags: Object.fromEntries(Object.entries(m.flags).filter(([k]) => !k.startsWith('once:'))) },
    macroHistory: g.macroHistory,
    rates: rates(m),
    players: g.players.map(x => publicPlayer(g, x)),
    businesses: g.businesses.filter(b => !b.closed || finished).map(b => bizView(g, b, pid)),
    feed: g.feed.slice(-80),
    chat: g.chat.filter(c => !c.to || c.to === pid || c.from === pid).slice(-150),
  };
  const me = p ? meView(g, p, finished) : null;
  const prices = pricesView(g);
  const auctions = p ? g.auctions.filter(a => a.year >= g.year - 1).map(a => offerView(g, p, a, finished || (a.resolved ?? false))) : [];
  const deals = p ? g.deals.filter(d => d.from === pid || d.to === pid) : [];
  return {
    ...base, me, prices, auctions, deals,
    final: finished && g.final ? { results: g.final.results, endedYear: g.final.endedYear, report: ((g.final as unknown as { reports?: Record<string, PlayerReport> }).reports ?? {})[pid] ?? null } : undefined,
    reveal: finished ? g.players.map(x => ({ id: x.id, goal: x.goal, history: x.history, netWorth: Math.round(netWorth(g, x)), stats: x.stats, health: x.health, family: x.family, happiness: x.happiness, skills: x.skills, profession: x.profession })) : undefined,
  };
}

/** Net monthly som a job offer would pay this player now (no overtime). */
function offerNet(g: GameState, p: Player, o: JobOffer): number {
  const tmp = { ...p, job: { track: o.track, level: o.level, base: o.base, employer: o.employer, energy: o.energy }, plan: { ...p.plan, overtime: 0 } } as Player;
  const tax = o.employer === 'local' ? BASE.salaryTax : o.employer === 'self' ? 0.08 : 0.1;
  return Math.round((salaryGross(g, tmp) * (1 - tax)) / 12);
}

/** Exact first-year budget for each profession on offer (setup screen). */
function setupPreview(g: GameState, p: Player) {
  return p.professionOptions.map(id => {
    const g2 = JSON.parse(JSON.stringify(g)) as GameState;
    const p2 = g2.players.find(x => x.id === p.id)!;
    applyProfession(g2, p2, id);
    const b = computeBudget(g2, p2);
    const debt = p2.loans.reduce((s, l) => s + l.principal, 0);
    return { id, income: Math.round(b.income / 12), expenses: Math.round(b.expenses / 12), net: Math.round(b.net / 12), cash: Math.round(p2.cash), debt: Math.round(debt), energyFree: energyCapacity(g2, p2) - energyUsed(g2, p2) };
  });
}

function meView(g: GameState, p: Player, finished: boolean) {
  const m = g.macro;
  const budget = computeBudget(g, p);
  return {
    ...p,
    assets: p.assets.map(a => assetView(g, a)),
    pending: p.pending.map((pe): EventView => {
      const def = EVENT_BY_ID[pe.eventId];
      const ctx = eventCtx(g, p, pe.uid, pe.params);
      return { uid: pe.uid, eventId: pe.eventId, params: pe.params, options: (def?.options ?? []).map(o => ({ id: o.id, cost: o.cost ? Math.round(o.cost(ctx)) : 0, available: optionOk(ctx, o), showFin: !!o.fin && p.skills.fin >= o.fin.level })) };
    }),
    privateOffers: p.privateOffers.map(o => offerView(g, p, o, finished)),
    jobOffers: p.jobOffers.map(o => ({ ...o, net: offerNet(g, p, o) })),
    setupPreview: g.phase === 'setup' && !p.setupDone ? setupPreview(g, p) : null,
    scheduled: [],
    derived: {
      budget, energyCap: energyCapacity(g, p), energyUsed: energyUsed(g, p), netWorth: Math.round(netWorth(g, p)), netWorthReal: Math.round(netWorth(g, p) / m.cpi),
      coverage: budget.passive / Math.max(1, coreExpenses(budget)), creditIncome: Math.round(creditIncome(g, p)), dsr: annualPayments(p) / Math.max(1, creditIncome(g, p)),
      forecast: forecast(g, p.slot, p.skills.fin),
    },
  };
}

function pricesView(g: GameState) {
  const m = g.macro;
  return {
    property: Object.fromEntries((['bishkek', 'osh', 'village'] as const).map(loc => [loc, {
      apartment: Math.round(propertyM2Price(m, { kind: 'apartment', location: loc })),
      house: Math.round(propertyM2Price(m, { kind: 'house', location: loc })),
      land: Math.round(propertyM2Price(m, { kind: 'land', location: loc })),
      commercial: Math.round(propertyM2Price(m, { kind: 'commercial', location: loc })),
    }])),
    sizes: PROPERTY_SIZES,
    fee: BASE.propertyFee,
    cars: CARS.map(c => ({ ...c, price: Math.round(c.price * m.cpi) })),
    instruments: { gold: m.gold * m.fx, stocks: m.stocks * m.fx, crypto: m.crypto * m.fx, usd: m.fx },
    spreads: BASE.spreads,
    businesses: BUSINESS_TYPES.map(t => ({ id: t.id, cost: Math.round(t.cost * m.cpi), locs: t.locs, energy: t.energy, minBiz: t.minBiz, extraSkill: t.extraSkill, special: t.special })),
  };
}

export type MeView = ReturnType<typeof meView>;

export type GameView = ReturnType<typeof viewFor>;
