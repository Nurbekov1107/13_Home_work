import { BASE, CARS, PROPERTY_SIZES } from './data/base';
import { BUSINESS_BY_ID } from './data/businesses';
import { EVENT_BY_ID } from './data/events';
import { GOALS } from './data/goals';
import { OPP_BY_ID } from './data/opportunities';
import { energyCapacity, energyUsed } from './budget';
import { optionOk, type Ctx } from './effects';
import {
  addLoan, assetProceeds, assetValue, bizValue, creditCheck, defaultP2P, isProperty, ownerShare, playerBusinesses, propertyM2Price,
  rateFor, renormalize, repayLoan, sellAssetRaw,
} from './finance';
import { applyProfession, createBusiness } from './player';
import { rngFor } from './rng';
import type { Action, ActionResult, Asset, Deal, GameState, Player, SkillKey } from './types';
import { clamp, feed, log, nextId } from './util';

const OK: ActionResult = { ok: true };
const fail = (error: string): ActionResult => ({ ok: false, error });
const isInt = (v: unknown, lo: number, hi: number) => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;
const isAmt = (v: unknown) => typeof v === 'number' && isFinite(v) && v > 0 && v < 1e11;
const SKILLS: SkillKey[] = ['prof', 'biz', 'fin', 'lang'];

export function eventCtx(g: GameState, p: Player, uid: string, params: Record<string, number | string>): Ctx {
  return { g, p, r: rngFor(g.seed, 'choice', p.slot, g.year, uid), params };
}

export function applyAction(g: GameState, p: Player, a: Action): ActionResult {
  if (!a || typeof a !== 'object' || typeof (a as { t?: unknown }).t !== 'string') return fail('err.bad');
  if (a.t === 'chat') return chat(g, p, a.text, a.to);
  if (a.t === 'setup') return setup(g, p, a.profession, a.goal);
  if (g.phase !== 'year') return fail('err.phase');
  if (a.t === 'ready') { p.ready = !!a.value; return OK; }
  if (a.t === 'dealRespond' || a.t === 'dealCancel') return dealAction(g, p, a);
  const res = yearAction(g, p, a);
  if (res.ok && a.t !== 'bid') p.ready = false;
  return res;
}

function setup(g: GameState, p: Player, prof: string, goal: string): ActionResult {
  if (g.phase !== 'setup') return fail('err.phase');
  if (p.setupDone) return fail('err.done');
  if (!p.professionOptions.includes(prof)) return fail('err.bad');
  if (!p.goalOptions.includes(goal as never) || !GOALS.find(x => x.id === goal)) return fail('err.bad');
  applyProfession(g, p, prof);
  p.goal = goal as Player['goal'];
  p.setupDone = true;
  return OK;
}

function chat(g: GameState, p: Player, text: string, to?: string): ActionResult {
  if (typeof text !== 'string') return fail('err.bad');
  const t = text.trim().slice(0, 500);
  if (!t) return fail('err.bad');
  if (to && !g.players.find(x => x.id === to)) return fail('err.bad');
  g.chat.push({ id: nextId(g, 'm'), from: p.id, to, text: t, ts: g.updatedAt, year: g.year });
  if (g.chat.length > 400) g.chat.splice(0, g.chat.length - 400);
  return OK;
}

function yearAction(g: GameState, p: Player, a: Action): ActionResult {
  const m = g.macro;
  switch (a.t) {
    case 'plan': {
      const pl = a.plan;
      if (!pl || typeof pl !== 'object') return fail('err.bad');
      if (![pl.overtime, pl.family, pl.health, pl.network].every(v => isInt(v, 0, 6))) return fail('err.bad');
      const biz: Record<string, number> = {};
      for (const [k, v] of Object.entries(pl.business ?? {})) {
        if (!isInt(v, 0, 6)) return fail('err.bad');
        const b = g.businesses.find(x => x.id === k && !x.closed);
        if (!b || !b.owners.some(o => o.playerId === p.id)) continue;
        if (v > 0) biz[k] = v;
      }
      const study: Partial<Record<SkillKey, number>> = {};
      for (const [k, v] of Object.entries(pl.study ?? {})) {
        if (!SKILLS.includes(k as SkillKey) || !isInt(v, 0, 6)) return fail('err.bad');
        if (v) study[k as SkillKey] = v;
      }
      if (pl.overtime > 0 && !p.job) return fail('err.noJob');
      const next = { overtime: pl.overtime, business: biz, study, paidStudy: !!pl.paidStudy, family: pl.family, health: pl.health, network: pl.network };
      const old = p.plan;
      p.plan = next;
      if (energyUsed(g, p) > energyCapacity(g, p) + 2) { p.plan = old; return fail('err.energy'); }
      for (const b of g.businesses) if (biz[b.id] && b.owners.some(o => o.playerId === p.id) && !b.hiredManager) b.managerId = p.id;
      return OK;
    }
    case 'lifestyle':
      if (!isInt(a.level, 1, 5)) return fail('err.bad');
      p.lifestyle = a.level; return OK;
    case 'wantsKids': p.wantsKids = !!a.value; return OK;
    case 'event': {
      const pe = p.pending.find(x => x.uid === a.uid);
      if (!pe) return fail('err.notFound');
      const def = EVENT_BY_ID[pe.eventId];
      const opt = def?.options.find(o => o.id === a.option);
      if (!opt) return fail('err.bad');
      const ctx = eventCtx(g, p, pe.uid, pe.params);
      if (!optionOk(ctx, opt)) return fail('err.unavailable');
      p.pending = p.pending.filter(x => x !== pe);
      opt.apply(ctx);
      p.decisions.push({ year: g.year, type: `event:${def.id}:${opt.id}`, amount: opt.cost ? Math.round(opt.cost(ctx)) : 0 });
      return OK;
    }
    case 'deposit':
      if (!isAmt(a.amount) || a.amount > p.cash + 0.5) return fail('err.cash');
      p.cash -= a.amount; p.deposit += a.amount; return OK;
    case 'withdraw':
      if (!isAmt(a.amount) || a.amount > p.deposit + 0.5) return fail('err.amount');
      p.deposit -= a.amount; p.cash += a.amount; return OK;
    case 'loan': {
      const maxYears = { consumer: 5, micro: 2, business: 7, agro: 5 }[a.kind];
      if (!maxYears || !isAmt(a.amount) || !isInt(a.years, 1, maxYears)) return fail('err.bad');
      if (a.kind === 'agro' && !(p.location === 'village' || playerBusinesses(g, p.id).some(b => BUSINESS_BY_ID[b.type].tags?.includes('agro')) || p.assets.some(x => x.kind === 'livestock'))) return fail('err.agroOnly');
      if (a.kind === 'business' && !playerBusinesses(g, p.id).length && !a.collateralAssetId) return fail('err.needBiz');
      if (a.collateralAssetId && !p.assets.find(x => x.id === a.collateralAssetId && isProperty(x))) return fail('err.bad');
      const cc = creditCheck(g, p, a.kind, a.amount, a.years);
      if (!cc.ok) return fail(cc.reason);
      addLoan(g, p, a.kind, a.amount, cc.rate, a.years, { collateralAssetId: a.collateralAssetId });
      p.cash += a.amount;
      p.decisions.push({ year: g.year, type: 'loan:' + a.kind, amount: a.amount });
      return OK;
    }
    case 'repay': {
      const l = p.loans.find(x => x.id === a.loanId);
      if (!l || !isAmt(a.amount)) return fail('err.bad');
      const amt = Math.min(a.amount, l.principal, p.cash);
      if (amt <= 0) return fail('err.cash');
      p.cash -= amt;
      repayLoan(g, p, l, amt);
      return OK;
    }
    case 'buyInstrument': {
      if (!['gold', 'stocks', 'crypto', 'usd'].includes(a.kind) || !isAmt(a.amount) || a.amount > p.cash + 0.5) return fail('err.cash');
      if (a.kind === 'stocks' && p.skills.fin < 1) return fail('err.needFin');
      const price = { gold: m.gold, stocks: m.stocks, crypto: m.crypto, usd: 1 }[a.kind] * m.fx;
      const units = (a.amount * (1 - BASE.spreads[a.kind])) / price;
      let asset = p.assets.find(x => x.kind === a.kind);
      if (!asset) { asset = { id: nextId(g, 'A'), kind: a.kind, units: 0, costBasis: 0, boughtYear: g.year }; p.assets.push(asset); }
      asset.units += units; asset.costBasis += a.amount;
      p.cash -= a.amount;
      p.decisions.push({ year: g.year, type: 'buy:' + a.kind, amount: a.amount, ref: asset.id });
      return OK;
    }
    case 'sellInstrument': {
      const asset = p.assets.find(x => x.kind === a.kind);
      if (!asset || !isAmt(a.amount)) return fail('err.bad');
      const proceeds = assetProceeds(g, asset);
      const frac = Math.min(1, a.amount / Math.max(1, proceeds));
      const got = proceeds * frac;
      asset.costBasis *= 1 - frac;
      asset.units *= 1 - frac;
      p.cash += got;
      if (asset.units * 1e6 < 1 || frac >= 0.999) p.assets = p.assets.filter(x => x !== asset);
      p.decisions.push({ year: g.year, type: 'sell:' + a.kind, amount: got, ref: asset.id });
      return OK;
    }
    case 'buyProperty': {
      const sizes = PROPERTY_SIZES[a.kind];
      if (!sizes || !sizes.some(s => s.size === a.size) || !['bishkek', 'osh', 'village'].includes(a.location)) return fail('err.bad');
      if (a.kind === 'commercial' && a.location === 'village') return fail('err.bad');
      const unitPrice = propertyM2Price(m, { kind: a.kind, location: a.location });
      const price = Math.round(a.size * unitPrice * (1 + BASE.propertyFee));
      const asset: Asset = { id: nextId(g, 'A'), kind: a.kind, location: a.location, units: a.size, quality: 1, costBasis: price, boughtYear: g.year };
      let loanAmt = 0;
      if (a.finance === 'cash') {
        if (p.cash + 0.5 < price) return fail('err.cash');
        p.cash -= price;
      } else {
        if (a.kind === 'land') return fail('err.noMortgage');
        const minDown = a.finance === 'gik' ? 0.1 : 0.2;
        if (!isAmt(a.down) || a.down < price * minDown || a.down > p.cash + 0.5 || a.down > price) return fail('err.down');
        loanAmt = price - a.down;
        const kind = a.finance === 'gik' ? 'gik' : 'mortgage';
        if (kind === 'gik') {
          const hasHome = p.assets.some(x => x.kind === 'apartment' || x.kind === 'house');
          if (hasHome || !a.asHome) return fail('err.gikEligible');
          if (loanAmt > 7000000 * m.cpi) return fail('err.gikLimit');
          if (!(p.flags.publicSector || (p.lastResult?.breakdown.income ?? 0) < 1200000 * m.cpi)) return fail('err.gikEligible');
          if (p.flags.gikTried === g.year) return fail('err.gikQueue');
          const r = rngFor(g.seed, 'gik', p.slot, g.year);
          if (!r.chance(p.flags.publicSector ? 0.65 : 0.4)) { p.flags.gikTried = g.year; return fail('err.gikQueue'); }
        }
        const years = kind === 'gik' ? 20 : 15;
        const cc = creditCheck(g, p, kind, loanAmt, years);
        if (!cc.ok) return fail(cc.reason);
        p.cash -= a.down;
        addLoan(g, p, kind, loanAmt, cc.rate, years, { collateralAssetId: asset.id });
        p.decisions.push({ year: g.year, type: 'loan:' + kind, amount: loanAmt, ref: asset.id });
      }
      p.assets.push(asset);
      if (a.asHome && (a.kind === 'apartment' || a.kind === 'house')) {
        for (const x of p.assets) x.isHome = false;
        asset.isHome = true; p.homeAssetId = asset.id; p.housing = 'own';
        if (a.location !== p.location) relocate(g, p, a.location);
      }
      m.reDemand[a.location] = (m.reDemand[a.location] ?? 0) + 0.004;
      p.decisions.push({ year: g.year, type: 'buy:' + a.kind, amount: price, ref: asset.id });
      feed(g, 'feed.property', { a: p.name, kind: a.kind, loc: a.location }, p.id);
      return OK;
    }
    case 'sellAsset': {
      const asset = p.assets.find(x => x.id === a.assetId);
      if (!asset) return fail('err.notFound');
      if (g.players.some(o => o.loans.some(l => l.kind === 'p2p' && l.collateralAssetId === asset.id))) return fail('err.collateral');
      if (asset.kind === 'scam') {
        const r = rngFor(g.seed, 'scamWithdraw', asset.id, g.year);
        if (p.flags['scamTry_' + asset.id] === g.year) return fail('err.frozen');
        p.flags['scamTry_' + asset.id] = g.year;
        if (r.chance(0.6)) {
          const got = (asset.value ?? 0) * 0.8;
          p.cash += got; p.assets = p.assets.filter(x => x !== asset);
          log(p, g.year, 'log.scamWithdrawOk', { amount: Math.round(got) }, 'good');
          p.decisions.push({ year: g.year, type: 'sell:scam', amount: got, ref: asset.id });
          return OK;
        }
        log(p, g.year, 'log.scamWithdrawFrozen', {}, 'bad');
        return { ok: true, info: { frozen: true } };
      }
      if (asset.kind === 'startup' || asset.kind === 'receivable' || asset.kind === 'npcShare') {
        if (asset.kind !== 'npcShare') return fail('err.illiquid');
      }
      if (asset.kind === 'newbuild' && asset.frozen) return fail('err.illiquid');
      const proceeds = asset.kind === 'npcShare' ? (asset.value ?? 0) * 0.6 : assetProceeds(g, asset);
      sellAssetRaw(g, p, asset, proceeds);
      if (asset.isHome) { p.housing = 'rentFlat'; }
      p.decisions.push({ year: g.year, type: 'sell:' + asset.kind, amount: proceeds, ref: asset.id });
      return OK;
    }
    case 'rentOut': {
      const asset = p.assets.find(x => x.id === a.assetId);
      if (!asset || !['apartment', 'house', 'commercial'].includes(asset.kind) || asset.isHome) return fail('err.bad');
      asset.rented = !!a.value; return OK;
    }
    case 'moveHome': {
      if (!['parents', 'rentRoom', 'rentFlat', 'own'].includes(a.housing)) return fail('err.bad');
      const loc = a.location ?? p.location;
      if (!['bishkek', 'osh', 'village'].includes(loc)) return fail('err.bad');
      if (a.housing === 'rentRoom' && loc === 'village') return fail('err.bad');
      if (a.housing === 'own') {
        const asset = p.assets.find(x => x.id === a.assetId && (x.kind === 'apartment' || x.kind === 'house'));
        if (!asset) return fail('err.notFound');
        for (const x of p.assets) x.isHome = false;
        asset.isHome = true; asset.rented = false; p.homeAssetId = asset.id;
        if (asset.location && asset.location !== p.location) relocate(g, p, asset.location);
      } else {
        for (const x of p.assets) x.isHome = false;
        p.homeAssetId = undefined;
        if (loc !== p.location) relocate(g, p, loc);
      }
      p.housing = a.housing;
      return OK;
    }
    case 'buyCar': {
      const car = CARS.find(c => c.id === a.model);
      if (!car) return fail('err.bad');
      const price = Math.round(car.price * m.cpi);
      const asset: Asset = { id: nextId(g, 'A'), kind: 'car', model: car.id, units: 1, costBasis: price, boughtYear: g.year, value: price };
      if (a.finance === 'cash') {
        if (p.cash + 0.5 < price) return fail('err.cash');
        p.cash -= price;
      } else {
        if (!isAmt(a.down) || a.down < price * 0.2 || a.down > p.cash + 0.5) return fail('err.down');
        const cc = creditCheck(g, p, 'car', price - a.down, 4);
        if (!cc.ok) return fail(cc.reason);
        p.cash -= a.down;
        addLoan(g, p, 'car', price - a.down, cc.rate, 4, { collateralAssetId: asset.id });
        p.decisions.push({ year: g.year, type: 'loan:car', amount: price - a.down, ref: asset.id });
      }
      p.assets.push(asset);
      p.reputation = clamp(p.reputation + car.status, 0, 100);
      p.eventHappy += car.happy;
      p.stats.statusSpent += car.status >= 4 ? price : 0;
      p.decisions.push({ year: g.year, type: 'buy:car:' + car.id, amount: price, ref: asset.id });
      feed(g, 'feed.car', { a: p.name, car: car.name }, p.id);
      return OK;
    }
    case 'openBusiness': {
      const t = BUSINESS_BY_ID[a.type];
      if (!t || !t.locs.includes(a.location)) return fail('err.bad');
      if (t.extraSkill && t.special === 'it' && p.skills[t.extraSkill.skill] < t.extraSkill.level) return fail('err.skill');
      const cost = Math.round(t.cost * m.cpi);
      const loan = a.loan ?? 0;
      if (typeof loan !== 'number' || loan < 0 || loan > cost * 0.5) return fail('err.bad');
      if (p.cash + loan + 0.5 < cost) return fail('err.cash');
      if (loan > 0) {
        const kind = t.tags?.includes('agro') ? 'agro' : 'business';
        const cc = creditCheck(g, p, kind, loan, 5);
        if (!cc.ok) return fail(cc.reason);
        addLoan(g, p, kind, loan, cc.rate, 5);
        p.cash += loan;
        p.decisions.push({ year: g.year, type: 'loan:' + kind, amount: loan });
      }
      p.cash -= cost;
      const b = createBusiness(g, a.type, a.location, p.id, cost);
      const free = energyCapacity(g, p) - energyUsed(g, p);
      p.plan.business[b.id] = Math.max(0, Math.min(t.energy, free));
      p.decisions.push({ year: g.year, type: 'open:' + a.type, amount: cost, ref: b.id });
      feed(g, 'feed.bizOpened', { a: p.name, type: a.type, loc: a.location }, p.id);
      return OK;
    }
    case 'bizManage': {
      const b = g.businesses.find(x => x.id === a.bizId && !x.closed);
      if (!b || ownerShare(b, p.id) <= 0) return fail('err.notFound');
      const majority = ownerShare(b, p.id) >= 0.5 || b.managerId === p.id;
      if (!majority) return fail('err.notMajority');
      if (typeof a.hiredManager === 'boolean') { b.hiredManager = a.hiredManager; if (a.hiredManager) delete p.plan.business[b.id]; else b.managerId = p.id; }
      if (typeof a.gray === 'boolean') { b.gray = a.gray; if (a.gray) p.decisions.push({ year: g.year, type: 'ethic:grayTax', amount: 0, ref: b.id }); }
      if (a.expand) {
        const t = BUSINESS_BY_ID[b.type];
        if (b.level >= 2 || b.age < 1 || t.special === 'it') return fail('err.bad');
        const cost = Math.round(t.cost * 0.8 * m.cpi);
        if (p.cash + 0.5 < cost) return fail('err.cash');
        p.cash -= cost; b.level = 2; b.invested += cost;
        p.decisions.push({ year: g.year, type: 'expand:' + b.type, amount: cost, ref: b.id });
      }
      return OK;
    }
    case 'sellBusiness': case 'closeBusiness': {
      const b = g.businesses.find(x => x.id === a.bizId && !x.closed);
      if (!b) return fail('err.notFound');
      const share = ownerShare(b, p.id);
      if (share <= 0) return fail('err.notFound');
      const t = BUSINESS_BY_ID[b.type];
      const val = a.t === 'sellBusiness' ? bizValue(g, b) * share * 0.95 : 0.3 * t.cost * m.cpi * share;
      if (a.t === 'closeBusiness' && share < 0.5) return fail('err.notMajority');
      p.cash += val;
      b.owners = b.owners.filter(o => o.playerId !== p.id);
      delete p.plan.business[b.id];
      if (b.owners.length === 0 || a.t === 'closeBusiness') {
        // remaining minority owners get their liquidation share
        for (const o of b.owners) { const op = g.players.find(x => x.id === o.playerId); if (op) op.cash += 0.3 * t.cost * m.cpi * o.share; }
        if (a.t === 'sellBusiness' && b.owners.length === 0) {
          // NPC buyer takes it over: it leaves the game board
        }
        b.closed = true;
      } else { renormalize(b); if (b.managerId === p.id) b.managerId = b.owners[0].playerId; }
      p.decisions.push({ year: g.year, type: (a.t === 'sellBusiness' ? 'sell:biz:' : 'close:biz:') + b.type, amount: val, ref: b.id });
      if (a.t === 'sellBusiness' && val > b.invested * share) p.flags.bizSaleProfit = 1;
      return OK;
    }
    case 'acceptJob': {
      const o = p.jobOffers.find(x => x.id === a.offerId);
      if (!o) return fail('err.notFound');
      if ((o.employer === 'russia' || o.employer === 'korea') && p.flags.travelBan) return fail('err.travelBan');
      const penalty = p.job?.contractUntil && p.job.contractUntil > g.year ? Math.round(150000 * m.cpi) : 0;
      const cost = (o.cost ?? 0) + penalty;
      if (p.cash + 0.5 < cost) return fail('err.cash');
      p.cash -= cost;
      const prevTrack = p.job?.track;
      p.job = { track: o.track, level: o.level, base: o.base, employer: o.employer, energy: o.energy };
      if (prevTrack && prevTrack !== o.track) p.skills.prof = o.track === 'it' && p.flags.bootcamp && prevTrack !== 'it' ? Math.max(1, Math.min(p.skills.prof, 2)) : Math.max(1, p.skills.prof - 1);
      if (o.employer === 'russia' || o.employer === 'korea') { p.abroad = o.employer; log(p, g.year, 'log.wentAbroad', { country: o.employer }, 'info'); feed(g, 'feed.abroad', { a: p.name, country: o.employer }, p.id); }
      else if (p.abroad) p.abroad = null;
      if (o.needsMove && o.location !== p.location) relocate(g, p, o.location, true);
      p.jobOffers = p.jobOffers.filter(x => x !== o);
      p.decisions.push({ year: g.year, type: 'career:job:' + o.label, amount: cost });
      return OK;
    }
    case 'quitJob': {
      if (!p.job) return fail('err.noJob');
      const penalty = p.job.contractUntil && p.job.contractUntil > g.year ? Math.round(150000 * m.cpi) : 0;
      p.cash -= penalty;
      if (p.abroad) p.abroad = null;
      p.job = null; p.plan.overtime = 0;
      p.decisions.push({ year: g.year, type: 'career:quit', amount: penalty });
      return OK;
    }
    case 'returnHome': {
      if (!p.abroad) return fail('err.bad');
      p.abroad = null; p.job = null; p.plan.overtime = 0;
      log(p, g.year, 'log.returned', {}, 'info');
      return OK;
    }
    case 'insurance':
      if (typeof a.health === 'boolean') p.insurance.health = a.health;
      if (typeof a.property === 'boolean') p.insurance.property = a.property;
      return OK;
    case 'buyOffer': return buyOffer(g, p, a.offerId);
    case 'bid': {
      const au = g.auctions.find(x => x.id === a.auctionId && !x.resolved && x.year === g.year);
      if (!au) return fail('err.notFound');
      if (typeof a.amount !== 'number' || !isFinite(a.amount) || a.amount < 0) return fail('err.bad');
      au.bids = au.bids ?? {};
      const prev = au.bids[p.id] ?? 0;
      if (a.amount === 0) { p.cash += prev; delete au.bids[p.id]; return OK; }
      if (a.amount < au.price) return fail('err.belowReserve');
      if (p.cash + prev + 0.5 < a.amount) return fail('err.cash');
      p.cash += prev - a.amount;
      au.bids[p.id] = Math.round(a.amount);
      return OK;
    }
    case 'donate': {
      if (!isAmt(a.amount) || a.amount > p.cash + 0.5) return fail('err.cash');
      p.cash -= a.amount;
      p.stats.donated += a.amount;
      p.reputation = clamp(p.reputation + Math.min(8, (a.amount / (200000 * m.cpi)) * 2), 0, 100);
      p.eventHappy += Math.min(5, a.amount / (100000 * m.cpi));
      p.decisions.push({ year: g.year, type: 'donate:' + String(a.cause).slice(0, 20), amount: a.amount });
      if (a.amount >= 300000 * m.cpi) feed(g, 'feed.donate', { a: p.name, amount: Math.round(a.amount), cause: String(a.cause).slice(0, 20) }, p.id);
      return OK;
    }
    case 'deal': return createDeal(g, p, a.deal);
    case 'p2pDefault': {
      const l = p.loans.find(x => x.id === a.loanId && x.kind === 'p2p');
      if (!l) return fail('err.notFound');
      defaultP2P(g, p, l, true);
      p.decisions.push({ year: g.year, type: 'ethic:p2pDefault', amount: l.principal });
      return OK;
    }
    default: return fail('err.bad');
  }
}

export function relocate(g: GameState, p: Player, loc: Player['location'], keepJob = false) {
  if (p.location === loc) return;
  p.location = loc;
  if (!keepJob && p.job && p.job.employer === 'local') { p.job = null; log(p, g.year, 'log.jobLostMove', {}, 'info'); }
  if (p.housing === 'rentRoom' && loc === 'village') p.housing = 'parents';
  if (p.housing === 'own') {
    const home = p.assets.find(x => x.isHome);
    if (!home || home.location !== loc) { if (home) home.isHome = false; p.homeAssetId = undefined; p.housing = loc === 'village' ? 'parents' : 'rentFlat'; }
  }
}

function buyOffer(g: GameState, p: Player, offerId: string): ActionResult {
  const o = p.privateOffers.find(x => x.id === offerId && !x.resolved);
  if (!o) return fail('err.notFound');
  const h = o.hidden ?? {};
  if (p.cash + 0.5 < o.price) return fail('err.cash');
  p.cash -= o.price;
  o.resolved = true;
  const tpl = OPP_BY_ID[o.template];
  switch (h.asset) {
    case 'apartment': case 'land': {
      const asset: Asset = { id: nextId(g, 'A'), kind: h.asset as Asset['kind'], location: h.loc as Asset['location'], units: Number(h.size), quality: Number(h.quality ?? 1), costBasis: o.price, boughtYear: g.year };
      p.assets.push(asset);
      if (h.corrupt) { p.flags.corruptLand = 2; p.flags.corruptLandId = 0; (asset as Asset).label = 'corrupt'; p.stats.bribes++; }
      break;
    }
    case 'recurring':
      p.recurring.push({ id: o.id, label: o.template, amount: Number(h.income), yearsLeft: 2, energy: 1 });
      break;
    case 'cashOutcome':
      p.flags['payout_' + o.id] = o.trueValue;
      break;
    case 'livestock': {
      let a = p.assets.find(x => x.kind === 'livestock');
      if (!a) { a = { id: nextId(g, 'A'), kind: 'livestock', units: 0, costBasis: 0, boughtYear: g.year }; p.assets.push(a); }
      a.units += Number(h.size); a.costBasis += o.price;
      break;
    }
  }
  p.decisions.push({ year: g.year, type: 'offer:' + tpl.id, amount: o.price, ref: o.id });
  return OK;
}

// ---------------- P2P deals ----------------
function validSide(g: GameState, owner: Player, s: Deal['give']): string | null {
  if (!s) return null;
  if (s.cash !== undefined && (typeof s.cash !== 'number' || s.cash < 0 || !isFinite(s.cash) || s.cash > owner.cash + 0.5)) return 'err.cash';
  for (const id of s.assetIds ?? []) {
    const a = owner.assets.find(x => x.id === id);
    if (!a) return 'err.notFound';
    if (owner.loans.some(l => l.collateralAssetId === id)) return 'err.collateral';
    if (a.kind === 'scam') return 'err.bad';
  }
  for (const bs of s.bizShares ?? []) {
    const b = g.businesses.find(x => x.id === bs.bizId && !x.closed);
    if (!b || typeof bs.share !== 'number' || bs.share <= 0 || bs.share > ownerShare(b, owner.id) + 1e-9) return 'err.bad';
  }
  return null;
}

function createDeal(g: GameState, p: Player, d: Omit<Deal, 'id' | 'from' | 'year' | 'status'>): ActionResult {
  if (!g.config.allowP2P) return fail('err.p2pOff');
  if (!d || typeof d !== 'object') return fail('err.bad');
  const to = g.players.find(x => x.id === d.to);
  if (!to || to.id === p.id) return fail('err.bad');
  if (!['trade', 'loan', 'gift'].includes(d.kind)) return fail('err.bad');
  const e1 = validSide(g, p, d.give ?? {});
  if (e1) return fail(e1);
  if (d.kind === 'loan') {
    const L = d.loan;
    if (!L || !isAmt(L.amount) || L.amount > p.cash + 0.5 || typeof L.rate !== 'number' || L.rate < 0 || L.rate > 1 || !isInt(L.years, 1, 10)) return fail('err.bad');
    if (L.collateralAssetId && !to.assets.find(x => x.id === L.collateralAssetId)) return fail('err.bad');
  }
  if (g.deals.filter(x => x.from === p.id && x.status === 'open').length >= 8) return fail('err.tooMany');
  const deal: Deal = {
    id: nextId(g, 'D'), from: p.id, to: to.id, year: g.year, status: 'open', kind: d.kind,
    give: d.kind === 'loan' ? {} : sanitizeSide(d.give), get: d.kind === 'trade' ? sanitizeSide(d.get) : {},
    loan: d.kind === 'loan' ? { amount: Math.round(d.loan!.amount), rate: d.loan!.rate, years: d.loan!.years, collateralAssetId: d.loan!.collateralAssetId } : undefined,
    note: typeof d.note === 'string' ? d.note.slice(0, 200) : undefined,
  };
  g.deals.push(deal);
  if (g.deals.length > 300) g.deals.splice(0, g.deals.length - 300);
  return { ok: true, info: { dealId: deal.id } };
}

function sanitizeSide(s?: Deal['give']): Deal['give'] {
  if (!s) return {};
  return {
    cash: s.cash ? Math.round(s.cash) : undefined,
    assetIds: Array.isArray(s.assetIds) ? s.assetIds.slice(0, 10).map(String) : undefined,
    bizShares: Array.isArray(s.bizShares) ? s.bizShares.slice(0, 5).map(b => ({ bizId: String(b.bizId), share: Number(b.share) })) : undefined,
  };
}

function dealAction(g: GameState, p: Player, a: Extract<Action, { t: 'dealRespond' } | { t: 'dealCancel' }>): ActionResult {
  const d = g.deals.find(x => x.id === a.dealId && x.status === 'open');
  if (!d) return fail('err.notFound');
  if (a.t === 'dealCancel') {
    if (d.from !== p.id) return fail('err.bad');
    d.status = 'cancelled'; return OK;
  }
  if (d.to !== p.id) return fail('err.bad');
  if (!a.accept) { d.status = 'rejected'; return OK; }
  return executeDeal(g, d);
}

export function executeDeal(g: GameState, d: Deal): ActionResult {
  const from = g.players.find(x => x.id === d.from)!;
  const to = g.players.find(x => x.id === d.to)!;
  if (d.kind === 'loan') {
    const L = d.loan!;
    if (from.cash + 0.5 < L.amount) { d.status = 'failed'; return fail('err.cash'); }
    if (L.collateralAssetId && !to.assets.find(x => x.id === L.collateralAssetId)) { d.status = 'failed'; return fail('err.notFound'); }
    from.cash -= L.amount; to.cash += L.amount;
    const loan = addLoan(g, to, 'p2p', L.amount, L.rate, L.years, { lenderId: from.id, collateralAssetId: L.collateralAssetId });
    from.assets.push({ id: nextId(g, 'A'), kind: 'receivable', units: 1, costBasis: L.amount, boughtYear: g.year, value: L.amount, loanId: loan.id, borrowerId: to.id });
    from.decisions.push({ year: g.year, type: 'p2p:lend', amount: L.amount, ref: loan.id });
    to.decisions.push({ year: g.year, type: 'p2p:borrow', amount: L.amount, ref: loan.id });
  } else {
    const e1 = validSide(g, from, d.give), e2 = validSide(g, to, d.get);
    if (e1 || e2) { d.status = 'failed'; return fail(e1 ?? e2 ?? 'err.bad'); }
    transfer(g, from, to, d.give);
    transfer(g, to, from, d.get);
    from.decisions.push({ year: g.year, type: 'p2p:trade', amount: (d.give.cash ?? 0) - (d.get.cash ?? 0), ref: d.id });
    to.decisions.push({ year: g.year, type: 'p2p:trade', amount: (d.get.cash ?? 0) - (d.give.cash ?? 0), ref: d.id });
  }
  from.stats.dealsDone++; to.stats.dealsDone++;
  d.status = 'accepted';
  feed(g, 'feed.deal', { a: from.name, b: to.name, kind: d.kind }, from.id);
  return OK;
}

function transfer(g: GameState, a: Player, b: Player, s: Deal['give']) {
  if (s.cash) { a.cash -= s.cash; b.cash += s.cash; }
  for (const id of s.assetIds ?? []) {
    const asset = a.assets.find(x => x.id === id);
    if (!asset) continue;
    a.assets = a.assets.filter(x => x !== asset);
    if (asset.isHome) { asset.isHome = false; a.homeAssetId = undefined; a.housing = a.location === 'village' ? 'parents' : 'rentFlat'; }
    if (asset.kind === 'receivable' && asset.loanId) {
      for (const pl of g.players) for (const l of pl.loans) if (l.id === asset.loanId) l.lenderId = b.id;
    }
    b.assets.push(asset);
  }
  for (const bs of s.bizShares ?? []) {
    const biz = g.businesses.find(x => x.id === bs.bizId);
    if (!biz) continue;
    const oa = biz.owners.find(o => o.playerId === a.id);
    if (!oa) continue;
    oa.share -= bs.share;
    const ob = biz.owners.find(o => o.playerId === b.id);
    if (ob) ob.share += bs.share; else biz.owners.push({ playerId: b.id, share: bs.share });
    biz.owners = biz.owners.filter(o => o.share > 1e-6);
    if (!biz.owners.some(o => o.playerId === a.id)) { delete a.plan.business[biz.id]; if (biz.managerId === a.id) biz.managerId = b.id; }
  }
}

export { assetValue };
