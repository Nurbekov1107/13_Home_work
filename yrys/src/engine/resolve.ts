import { BASE } from './data/base';
import { BUSINESS_BY_ID } from './data/businesses';
import { EVENT_BY_ID, EVENTS } from './data/events';
import { OPP_TEMPLATES } from './data/opportunities';
import { runBusinesses } from './business';
import { computeBudget, coreExpenses, energyCapacity, energyUsed } from './budget';
import { optionOk, type Ctx } from './effects';
import { assetValue, carModel, coverDeficit, netWorth, playerBusinesses, serviceLoans, totalDebt, assetsValue } from './finance';
import { careerStep, generateJobOffers } from './jobs';
import { snapshotMacro, stepMacro, rates } from './macro';
import { createBusiness } from './player';
import { rngFor } from './rng';
import { applyXp, updateStats } from './stats';
import type { Breakdown, GameState, Opportunity, Player } from './types';
import { clamp, feed, log, nextId } from './util';
import { eventCtx } from './actions';

export function startYear(g: GameState, now: number) {
  for (const p of g.players) {
    p.depositStart = p.deposit;
    p.eventEnergy = p.flags.energyNext ?? 0;
    delete p.flags.energyNext;
    p.eventHappy = 0;
    p.ready = false;
    // Scheduled + random life events
    const due = p.scheduled.filter(s => s.year <= g.year);
    p.scheduled = p.scheduled.filter(s => s.year > g.year);
    p.pending = due.filter(s => EVENT_BY_ID[s.eventId]).map(s => ({ uid: nextId(g, 'E'), eventId: s.eventId, params: s.params ?? {}, year: g.year }));
    const r = rngFor(g.seed, 'ev', p.slot, g.year);
    const n = (p.pending.length >= 2 ? 0 : 1) + (r.chance(0.55) ? 1 : 0);
    const chosen = new Set(p.pending.map(x => x.eventId));
    for (let i = 0; i < n; i++) {
      const probe: Ctx = { g, p, r, params: {} };
      const def = r.weighted(EVENTS.filter(e => !e.scheduledOnly && !chosen.has(e.id)), e => e.w(probe));
      if (!def) break;
      chosen.add(def.id);
      const gctx: Ctx = { g, p, r: rngFor(g.seed, 'evgen', p.slot, g.year, def.id), params: {} };
      p.pending.push({ uid: nextId(g, 'E'), eventId: def.id, params: def.gen ? def.gen(gctx) : {}, year: g.year });
    }
    // Offers
    p.privateOffers = generatePrivateOffers(g, p);
    p.jobOffers = generateJobOffers(g, p, rngFor(g.seed, 'jobs', p.slot, g.year));
    // Clean plan from businesses no longer owned
    for (const id of Object.keys(p.plan.business)) {
      const b = g.businesses.find(x => x.id === id);
      if (!b || b.closed || !b.owners.some(o => o.playerId === p.id)) delete p.plan.business[id];
    }
    if (!p.job) p.plan.overtime = 0;
  }
  g.auctions = g.auctions.filter(a => a.year >= g.year - 2);
  generateAuctions(g);
  g.deadline = g.config.timerSec > 0 ? now + g.config.timerSec * 1000 : null;
}

function generatePrivateOffers(g: GameState, p: Player): Opportunity[] {
  const r = rngFor(g.seed, 'offers', p.slot, g.year);
  const out: Opportunity[] = [];
  for (const t of r.shuffle(OPP_TEMPLATES.filter(t => t.kind === 'private'))) {
    if (out.length >= 2) break;
    const w = t.w ? t.w(g, p) : 0;
    if (w <= 0 || !r.chance(Math.min(0.6, 0.3 * w))) continue;
    const o = t.make(g, r, p);
    out.push({ ...o, id: nextId(g, 'O'), template: t.id, kind: 'private', year: g.year, ownerId: p.id });
  }
  return out;
}

function generateAuctions(g: GameState) {
  const r = rngFor(g.seed, 'auctions', g.year);
  const humans = g.players.length;
  const n = clamp(Math.round(humans * 0.45) + (r.chance(0.5) ? 1 : 0), 1, 4);
  const tpls = OPP_TEMPLATES.filter(t => t.kind === 'auction');
  for (let i = 0; i < n; i++) {
    const t = r.pick(tpls);
    const o = t.make(g, r);
    g.auctions.push({ ...o, id: nextId(g, 'X'), template: t.id, kind: 'auction', year: g.year, bids: {} });
  }
}

function resolveAuctions(g: GameState) {
  for (const au of g.auctions.filter(a => a.year === g.year && !a.resolved)) {
    au.resolved = true;
    const bids = Object.entries(au.bids ?? {}).filter(([, v]) => v >= au.price);
    if (!bids.length) { for (const [pid, v] of Object.entries(au.bids ?? {})) { const p = g.players.find(x => x.id === pid); if (p) p.cash += v; } continue; }
    bids.sort((a, b) => b[1] - a[1] || (g.players.find(x => x.id === b[0])!.reputation - g.players.find(x => x.id === a[0])!.reputation));
    const [wid, wbid] = bids[0];
    au.winnerId = wid;
    for (const [pid, v] of Object.entries(au.bids ?? {})) if (pid !== wid) { const p = g.players.find(x => x.id === pid); if (p) p.cash += v; }
    const w = g.players.find(x => x.id === wid)!;
    const h = au.hidden ?? {};
    if (h.asset === 'business') {
      const b = createBusiness(g, String(h.type), h.loc as Player['location'], w.id, wbid, 2);
      b.lastProfit = Number(h.profit);
      w.plan.business[b.id] = 0;
      b.hiredManager = true;
    } else if (h.asset === 'npcShare') {
      w.assets.push({ id: nextId(g, 'A'), kind: 'npcShare', units: 1, costBasis: wbid, boughtYear: g.year, value: wbid, income: Number(h.income), age: 6 });
    } else {
      w.assets.push({ id: nextId(g, 'A'), kind: h.asset as 'apartment', location: h.loc as Player['location'], units: Number(h.size), quality: Number(h.quality ?? 1), costBasis: wbid, boughtYear: g.year, label: h.legal ? 'legal' : undefined });
    }
    w.decisions.push({ year: g.year, type: 'auction:' + au.template, amount: wbid, ref: au.id });
    log(w, g.year, 'log.auctionWon', { amount: wbid, tpl: au.template }, 'good');
    feed(g, 'feed.auction', { a: w.name, tpl: au.template, amount: wbid }, w.id);
  }
}

export function autoResolveEvents(g: GameState, p: Player) {
  for (const pe of [...p.pending]) {
    const def = EVENT_BY_ID[pe.eventId];
    if (!def) { p.pending = p.pending.filter(x => x !== pe); continue; }
    const ctx = eventCtx(g, p, pe.uid, pe.params);
    const opt = def.options.find(o => o.default && optionOk(ctx, o)) ?? def.options.filter(o => optionOk(ctx, o)).slice(-1)[0];
    p.pending = p.pending.filter(x => x !== pe);
    opt.apply(ctx);
    p.decisions.push({ year: g.year, type: `event:${def.id}:${opt.id}:auto`, amount: opt.cost ? Math.round(opt.cost(ctx)) : 0 });
  }
}

export function resolveYear(g: GameState, now: number) {
  const m = g.macro;
  for (const p of g.players) autoResolveEvents(g, p);
  const nwBefore: Record<string, number> = {};
  for (const p of g.players) nwBefore[p.id] = netWorth(g, p);
  const logStart: Record<string, number> = {};
  for (const p of g.players) logStart[p.id] = p.log.length;

  resolveAuctions(g);
  const biz = runBusinesses(g);
  const bizProfit: Record<string, number> = {};
  for (const [id, r] of Object.entries(biz)) bizProfit[id] = r.profit;

  // Debt service pre-pass (moves P2P payments to lenders)
  const paid: Record<string, number> = {};
  for (const p of g.players) { p.flags._p2pIn = 0; }
  for (const p of g.players) paid[p.id] = serviceLoans(g, p).paid;

  const budgets: Record<string, Breakdown> = {};
  for (const p of g.players) {
    const vr = rngFor(g.seed, 'vac', p.slot, g.year);
    const vacancy: Record<string, number> = {};
    for (const a of p.assets) if (a.rented) vacancy[a.id] = a.kind === 'commercial' ? (vr.chance(0.25) ? 0.5 : vr.range(0, 0.12)) : vr.int(0, 3) / 12;
    const b = computeBudget(g, p, { bizProfit, vacancy, loanPaid: paid[p.id], p2pIn: p.flags._p2pIn ?? 0 });
    if (p.flags.incomeCut) {
      const cut = b.salary * Math.min(0.9, p.flags.incomeCut);
      b.salary -= cut; b.income -= cut; b.net -= cut;
      delete p.flags.incomeCut;
    }
    const depInterest = (Math.min(p.depositStart, p.deposit) + 0.5 * Math.max(0, p.deposit - p.depositStart)) * rates(m).deposit;
    // P2P receipts were already credited to cash in the pre-pass; loans already paid → subtract from cash here
    p.cash += b.income - depInterest - b.p2pIn - b.expenses;
    p.deposit += depInterest;
    for (const k of Object.keys(p.flags)) if (k.startsWith('payout_')) { p.cash += p.flags[k]; log(p, g.year, 'log.payout', { amount: Math.round(p.flags[k]) }, p.flags[k] > 0 ? 'good' : 'bad'); delete p.flags[k]; }
    if (b.business > 0) p.flags.bizProfitSum = (p.flags.bizProfitSum ?? 0) + b.business / m.cpi; // real
    budgets[p.id] = b;
  }

  for (const p of g.players) {
    const b = budgets[p.id];
    const happyBefore = p.happiness;
    const st = updateStats(g, p, b);
    // Skills
    for (const [k, v] of Object.entries(p.plan.study)) p.xp[k as keyof typeof p.xp] += (v ?? 0) * (p.plan.paidStudy ? 2 : 1);
    if (p.job && !p.job.partTime) p.xp.prof += 1;
    const managed = playerBusinesses(g, p.id).filter(x => x.managerId === p.id && !x.hiredManager).length;
    p.xp.biz += Math.min(1.5, managed);
    if (p.assets.filter(a => ['stocks', 'gold', 'usd', 'apartment', 'commercial'].includes(a.kind)).length >= 2) p.xp.fin += 0.5;
    if (p.abroad) p.xp.lang += 1;
    applyXp(p);
    careerStep(g, p, rngFor(g.seed, 'career', p.slot, g.year));
    familyStep(g, p);
    deferredStep(g, p);
    if (p.abroad) { p.abroadYears += 1; p.flags.abroadTotal = (p.flags.abroadTotal ?? 0) + 1; }
    for (const rc of p.recurring) rc.yearsLeft -= 1;
    p.recurring = p.recurring.filter(rc => rc.yearsLeft > 0);
    for (const k of ['creditBan', 'travelBan', 'collection', 'stigma', 'spouseLeave', 'bribeRisk', 'kickbackRisk', 'corruptLand']) {
      if (p.flags[k]) { p.flags[k] -= 1; if (p.flags[k] <= 0) delete p.flags[k]; }
    }
    if (!p.flags.spouseLeave && p.married && p.flags.spouseWasWorking) { p.spouseWorks = true; delete p.flags.spouseWasWorking; }
    const profitable = playerBusinesses(g, p.id).filter(x => x.lastProfit > 0).length;
    if (profitable >= 2) p.flags.ach_biz2 = 1;
    if (playerBusinesses(g, p.id).some(x => !['itstudio', 'truck'].includes(x.type))) p.flags.ach_employer = 1;
    p.age += 1;
    p.lastResult = { year: g.year, breakdown: b, deltas: { ...st.deltas, happiness: g.year === 1 ? 0 : st.happiness - happyBefore }, log: [], netWorthBefore: nwBefore[p.id], netWorthAfter: 0 };
    (p as Player & { _free?: number })._free = st.free;
  }

  // Macro transition → next year's prices
  stepMacro(g);
  const newsIds = new Set(m.news.map(n => n.id));
  for (const p of g.players) {
    if (newsIds.has('publicRaise') && p.job && ['teacher', 'doctor', 'gov'].includes(p.job.track) && p.job.employer === 'local') p.job.base = Math.round(p.job.base * 1.15);
    for (const a of p.assets) {
      if (a.kind === 'car') a.value = Math.round((a.value ?? 0) * (1 - (carModel(a.model)?.depreciation ?? 0.1)) * (1 + m.inflation * 0.5));
      if (a.kind === 'livestock') { const r = rngFor(g.seed, 'herd', p.slot, g.year); a.units = Math.max(0, Math.round(a.units * (1 + r.range(0.08, 0.2) - (newsIds.has('drought') ? 0.15 : 0)))); }
    }
    if (newsIds.has('bankFailure') && p.deposit > 1000000 * m.cpi) {
      const r = rngFor(g.seed, 'bankfail', p.slot, g.year);
      if (r.chance(0.3)) { const loss = (p.deposit - 1000000 * m.cpi) * 0.5; p.deposit -= loss; log(p, g.year, 'log.bankFailLoss', { amount: Math.round(loss) }, 'bad'); p.decisions.push({ year: g.year, type: 'loss:bankFailure', amount: loss }); }
    }
    coverDeficit(g, p);
  }

  for (const p of g.players) {
    const b = budgets[p.id];
    const nw = netWorth(g, p);
    const cov = b.passive / Math.max(1, coreExpenses(b));
    p.history.push({
      year: g.year, age: p.age, cash: Math.round(p.cash), deposit: Math.round(p.deposit), assets: Math.round(assetsValue(g, p)), debt: Math.round(totalDebt(p)),
      netWorth: Math.round(nw), netWorthReal: Math.round(nw / m.cpi), income: Math.round(b.income), passive: Math.round(b.passive), expenses: Math.round(b.expenses),
      salary: Math.round(b.salary), business: Math.round(b.business), health: Math.round(p.health), stress: Math.round(p.stress), family: Math.round(p.family),
      reputation: Math.round(p.reputation), happiness: Math.round(p.happiness), energyFree: (p as Player & { _free?: number })._free ?? 0, lifestyle: p.lifestyle, cpi: m.cpi, coverage: Math.round(cov * 100) / 100,
    });
    delete (p as Player & { _free?: number })._free;
    if (p.lastResult) { p.lastResult.netWorthAfter = nw; p.lastResult.log = p.log.slice(logStart[p.id]); }
  }
  g.macroHistory.push(snapshotMacro(m));
  g.deals = g.deals.filter(d => d.status === 'open' ? d.year >= g.year - 1 : d.year >= g.year - 3);
  g.year += 1;
  return now;
}

function familyStep(g: GameState, p: Player) {
  for (const k of p.kids) k.age += 1;
  const r = rngFor(g.seed, 'family', p.slot, g.year);
  if (p.married && p.age < 42 && p.kids.length < 5) {
    const pBirth = p.wantsKids ? (p.kids.length === 0 ? 0.4 : 0.3) * (p.family > 40 ? 1 : 0.6) : 0.04;
    if (r.chance(pBirth)) {
      p.kids.push({ age: 0 });
      log(p, g.year, 'log.baby', {}, 'good');
      p.eventHappy += 6;
      p.family = clamp(p.family + 6, 0, 100);
      p.scheduled.push({ year: g.year + 1, eventId: 'beshik_toi' });
      feed(g, 'feed.baby', { a: p.name }, p.id);
      if (p.spouseWorks && p.housing !== 'parents') { p.spouseWorks = false; p.flags.spouseLeave = 2; p.flags.spouseWasWorking = 1; }
      p.decisions.push({ year: g.year, type: 'life:baby', amount: 0 });
    }
  }
  if (p.kids.some(k => k.age === 7)) p.flags.schoolChosen = p.flags.schoolChosen ?? 0;
  if (p.kids.every(k => k.age > 8)) delete p.flags.schoolChosen;
}

function deferredStep(g: GameState, p: Player) {
  const r = rngFor(g.seed, 'deferred', p.slot, g.year);
  const m = g.macro;
  if (p.flags.bribeRisk && r.chance(0.15)) {
    const fine = 900000 * m.cpi;
    p.cash -= fine; p.reputation = clamp(p.reputation - 25, 0, 100); p.stress = clamp(p.stress + 25, 0, 100);
    if (p.job && ['gov', 'doctor', 'teacher'].includes(p.job.track)) p.job = null;
    delete p.flags.bribeRisk;
    log(p, g.year, 'log.bribeCase', { amount: Math.round(fine) }, 'bad');
    feed(g, 'feed.scandal', { a: p.name }, p.id);
    p.decisions.push({ year: g.year, type: 'loss:bribeCase', amount: fine });
  }
  if (p.flags.kickbackRisk && r.chance(0.2)) {
    const fine = 2 * (p.flags.kickbackSum ?? 1000000) + 500000 * m.cpi;
    p.cash -= fine; p.reputation = clamp(p.reputation - 25, 0, 100); p.stress = clamp(p.stress + 25, 0, 100);
    delete p.flags.kickbackRisk;
    log(p, g.year, 'log.kickbackCase', { amount: Math.round(fine) }, 'bad');
    feed(g, 'feed.scandal', { a: p.name }, p.id);
    p.decisions.push({ year: g.year, type: 'loss:kickbackCase', amount: fine });
  }
  if (p.flags.corruptLand && r.chance(0.3)) {
    const lost = p.assets.filter(a => a.label === 'corrupt');
    p.assets = p.assets.filter(a => a.label !== 'corrupt');
    if (lost.length) { p.reputation = clamp(p.reputation - 15, 0, 100); log(p, g.year, 'log.landSeized', {}, 'bad'); feed(g, 'feed.scandal', { a: p.name }, p.id); }
    delete p.flags.corruptLand;
  }
  for (const a of [...p.assets]) {
    if (a.label === 'legal') {
      if (r.chance(0.6)) { p.assets = p.assets.filter(x => x !== a); log(p, g.year, 'log.legalLoss', {}, 'bad'); p.decisions.push({ year: g.year, type: 'loss:legal', amount: a.costBasis }); }
      else a.label = undefined;
    }
    if (a.kind === 'scam') {
      const age = a.age ?? 0;
      const collapse = [0.35, 0.55, 0.75, 0.9, 0.95][Math.min(4, age)];
      if (r.chance(collapse)) {
        p.assets = p.assets.filter(x => x !== a);
        p.stats.scamLost += a.costBasis;
        p.eventHappy -= 6; p.stress = clamp(p.stress + 10, 0, 100);
        log(p, g.year, 'log.scamCollapsed', { amount: Math.round(a.value ?? 0) }, 'bad');
        feed(g, 'feed.scamCollapsed', { a: p.name }, p.id);
        p.decisions.push({ year: g.year, type: 'loss:pyramid', amount: a.costBasis });
      } else {
        const payout = (a.value ?? 0) * 0.5;
        p.cash += payout;
        a.age = age + 1;
        log(p, g.year, 'log.scamPayout', { amount: Math.round(payout) }, 'good');
      }
    }
    if (a.kind === 'startup' && (a.completeYear ?? 0) <= g.year) {
      p.assets = p.assets.filter(x => x !== a);
      const v = a.costBasis * (a.multiple ?? 0) * m.cpi;
      if (v > 0) { p.cash += v; log(p, g.year, 'log.startupExit', { amount: Math.round(v) }, 'good'); feed(g, 'feed.startupExit', { a: p.name, amount: Math.round(v) }, p.id); }
      else log(p, g.year, 'log.startupDead', {}, 'bad');
      p.decisions.push({ year: g.year, type: 'result:startup', amount: v - a.costBasis });
    }
    if (a.kind === 'newbuild') {
      if (!a.frozen && (a.completeYear ?? 0) > g.year) {
        const pf = m.phase === 'crisis' ? 0.22 : m.phase === 'slowdown' ? 0.12 : 0.05;
        if (r.chance(pf)) { a.frozen = true; a.completeYear = g.year + 3; log(p, g.year, 'log.newbuildFrozen', {}, 'bad'); }
      } else if ((a.completeYear ?? 0) <= g.year) {
        if (!a.frozen || r.chance(0.6)) { const wasFrozen = !!a.frozen; a.kind = 'apartment'; a.frozen = false; a.quality = wasFrozen ? 0.95 : 1; log(p, g.year, 'log.newbuildDone', {}, 'good'); }
        else { p.assets = p.assets.filter(x => x !== a); p.cash += a.costBasis * 0.25; log(p, g.year, 'log.newbuildLost', {}, 'bad'); p.decisions.push({ year: g.year, type: 'loss:newbuild', amount: a.costBasis * 0.75 }); }
      }
    }
    if (a.kind === 'npcShare') {
      if (r.chance((a.age ?? 10) / 100)) { p.assets = p.assets.filter(x => x !== a); log(p, g.year, 'log.npcShareLost', {}, 'bad'); p.decisions.push({ year: g.year, type: 'loss:npcShare', amount: a.costBasis }); }
      else a.value = Math.round((a.income ?? 0) * m.cpi * 3);
    }
  }
  if (p.flags.deported) {
    p.abroad = null; p.job = null; p.flags.travelBan = 5; delete p.flags.deported;
    feed(g, 'feed.deported', { a: p.name }, p.id);
  }
}

export { assetValue, energyCapacity, energyUsed, BASE, BUSINESS_BY_ID };
