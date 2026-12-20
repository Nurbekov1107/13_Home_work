import { BASE, START_AGE } from './data/base';
import { BUSINESS_BY_ID } from './data/businesses';
import { PROFESSION_BY_ID } from './data/professions';
import { addLoan } from './finance';
import type { BotStrategyId, Business, EnergyPlan, GameState, Player } from './types';
import { nextId } from './util';

export function emptyPlan(): EnergyPlan {
  return { overtime: 0, business: {}, study: {}, paidStudy: false, family: 1, health: 1, network: 0 };
}

export function blankPlayer(id: string, slot: number, name: string, isBot: boolean, bot?: BotStrategyId): Player {
  return {
    id, slot, name, isBot, bot, avatar: slot % 12, connected: !isBot,
    goalOptions: [], professionOptions: [], setupDone: false,
    age: START_AGE, location: 'bishkek', cash: 0, deposit: 0, depositStart: 0,
    job: null, abroad: null, abroadYears: 0, housing: 'parents', lifestyle: 2, lifestyleRef: 2,
    married: false, dating: false, spouseIncome: 0, spouseWorks: false, wantsKids: true, kids: [],
    health: 75, stress: 35, family: 50, reputation: 40, happiness: 55,
    skills: { prof: 1, biz: 0, fin: 0, lang: 1 }, xp: { prof: 0, biz: 0, fin: 0, lang: 0 },
    plan: emptyPlan(), loans: [], assets: [], recurring: [], insurance: { health: false, property: false },
    flags: {}, pending: [], scheduled: [], privateOffers: [], jobOffers: [], ready: false,
    history: [], log: [], decisions: [], lastResult: null, achievements: [],
    stats: { helped: 0, donated: 0, defaults: 0, p2pDefaults: 0, tois: 0, interestPaid: 0, statusSpent: 0, scamLost: 0, bribes: 0, dealsDone: 0, burnouts: 0, yearsUnemployed: 0 },
    eventHappy: 0, eventEnergy: 0,
  };
}

export function createBusiness(g: GameState, type: string, location: Player['location'], ownerId: string, invested: number, age = 0): Business {
  const t = BUSINESS_BY_ID[type];
  const b: Business = {
    id: nextId(g, 'B'), type, location, owners: [{ playerId: ownerId, share: 1 }], managerId: ownerId, hiredManager: false,
    openedYear: g.year, invested, age, level: 1, gray: false, lastRevenue: 0, lastProfit: 0, cumProfit: 0, quality: 0.8, lossYears: 0,
    stage: t.special === 'it' ? 0 : undefined,
  };
  if (age > 0) {
    // established business: estimate typical profit
    const rev = t.rev * 12 * g.macro.cpi * 0.85;
    b.lastRevenue = rev;
    b.lastProfit = rev * (1 - t.varCost - t.tax) - t.fixed * 12 * g.macro.cpi;
  }
  g.businesses.push(b);
  return b;
}

export function applyProfession(g: GameState, p: Player, profId: string) {
  const pr = PROFESSION_BY_ID[profId];
  if (!pr) throw new Error('bad profession');
  p.profession = pr.id;
  p.location = pr.location;
  p.job = pr.job ? { ...pr.job } : null;
  p.housing = pr.housing;
  p.cash = pr.cash;
  p.married = pr.married;
  p.spouseIncome = pr.spouseIncome;
  p.spouseWorks = pr.spouseWorks;
  p.kids = pr.kids.map(k => ({ ...k }));
  p.skills = { ...pr.skills };
  p.health = pr.health; p.stress = pr.stress; p.family = pr.family; p.reputation = pr.reputation;
  p.flags = { ...(pr.flags ?? {}) };
  p.lifestyle = pr.lifestyle ?? 2; p.lifestyleRef = p.lifestyle;
  p.plan = emptyPlan();
  for (const a of pr.assets) {
    if (a.kind === 'car') {
      p.assets.push({ id: nextId(g, 'A'), kind: 'car', model: a.model, units: 1, costBasis: a.value ?? 0, boughtYear: 0, value: a.value });
    } else if (a.kind === 'house') {
      const loc = a.location ?? p.location;
      const units = a.units ?? 100;
      const quality = (a.value ?? units * BASE.m2[loc]) / (units * BASE.m2[loc]);
      const id = nextId(g, 'A');
      p.assets.push({ id, kind: 'house', location: loc, units, quality, costBasis: a.value ?? 0, boughtYear: 0, isHome: !!a.isHome });
      if (a.isHome) p.homeAssetId = id;
    } else if (a.kind === 'livestock') {
      p.assets.push({ id: nextId(g, 'A'), kind: 'livestock', units: a.units ?? 10, costBasis: (a.units ?? 10) * 12000, boughtYear: 0 });
    }
  }
  for (const l of pr.loans) {
    const kind = l.kind;
    const collateral = kind === 'car' ? p.assets.find(a => a.kind === 'car')?.id : undefined;
    addLoan(g, p, kind, l.amount, l.rate, l.years, { label: l.label, collateralAssetId: collateral, createdYear: 0 });
  }
  if (pr.business) {
    const t = BUSINESS_BY_ID[pr.business];
    const b = createBusiness(g, pr.business, p.location, p.id, t.cost, 2);
    p.plan.business[b.id] = t.energy;
  }
  // default plan: fill remaining energy sensibly
  const jobE = p.job ? p.job.energy : 0;
  const bizE = Object.values(p.plan.business).reduce((s, v) => s + v, 0);
  let free = BASE.energyBase - jobE - bizE;
  p.plan.family = free > 0 ? 1 : 0; free -= p.plan.family;
  p.plan.health = free > 0 ? 1 : 0; free -= p.plan.health;
  p.decisions.push({ year: 0, type: 'start:' + pr.id, amount: 0 });
}
