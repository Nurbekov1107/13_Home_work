import { BASE, LOCATIONS } from './data/base';
import { BUSINESS_BY_ID, HIRED_MANAGER_COST } from './data/businesses';
import { energyCapacity, energyUsed } from './budget';
import { realFx, sectorMult } from './macro';
import { rngFor } from './rng';
import type { Business, GameState } from './types';
import { clamp, feed, log } from './util';

export interface BizResult { revenue: number; profit: number; fine: number; closed?: boolean }

function competitors(g: GameState, b: Business): number {
  const myOwners = new Set(b.owners.map(o => o.playerId));
  return g.businesses.filter(x => x !== b && !x.closed && x.type === b.type && x.location === b.location && !x.owners.some(o => myOwners.has(o.playerId))).length;
}

export function bizQuality(g: GameState, b: Business): number {
  const t = BUSINESS_BY_ID[b.type];
  const mgr = g.players.find(p => p.id === b.managerId);
  const bizSkill = Math.max(0, ...b.owners.map(o => g.players.find(p => p.id === o.playerId)?.skills.biz ?? 0));
  let q: number;
  if (b.hiredManager || !mgr) {
    q = 0.8 + 0.03 * (bizSkill - t.minBiz);
  } else {
    const e = mgr.plan.business[b.id] ?? 0;
    q = 0.5 + 0.45 * Math.min(1, e / t.energy) + 0.07 * (mgr.skills.biz - t.minBiz);
    if (t.extraSkill) {
      const s = mgr.skills[t.extraSkill.skill];
      if (s < t.extraSkill.level) q -= 0.08 * (t.extraSkill.level - s);
    }
    if (energyUsed(g, mgr) > energyCapacity(g, mgr)) q *= 0.88;
    if (mgr.location !== b.location && t.special !== 'it') q -= 0.15;
    if (mgr.abroad) q -= 0.25;
  }
  if (b.relativeHired) q -= 0.08;
  return clamp(q, 0.25, 1.25);
}

export function runBusinesses(g: GameState): Record<string, BizResult> {
  const out: Record<string, BizResult> = {};
  const m = g.macro;
  for (const b of g.businesses) {
    if (b.closed) continue;
    const t = BUSINESS_BY_ID[b.type];
    const r = rngFor(g.seed, 'biz', b.id, g.year);
    const q = bizQuality(g, b);
    b.quality = q;
    let revenue = 0, profit = 0, fine = 0;
    if (t.special === 'it') {
      const mgr = g.players.find(p => p.id === b.managerId);
      const eFrac = mgr ? Math.min(1, (mgr.plan.business[b.id] ?? 0) / t.energy) : 0;
      const prof = mgr?.skills.prof ?? 0, lang = mgr?.skills.lang ?? 0, biz = mgr?.skills.biz ?? 0;
      const st = b.stage ?? 0;
      const boom = m.flags.itBoom ? 0.08 : 0;
      if (st === 0) {
        profit = -0.45 * t.cost * m.cpi;
        const up = clamp(0.1 + 0.07 * (prof - 3) + 0.05 * (lang - 2) + 0.03 * biz + 0.15 * eFrac + boom, 0.03, 0.6);
        const fail = clamp(0.3 - 0.04 * (prof - 3) - 0.08 * eFrac, 0.08, 0.55);
        const roll = r.next();
        if (roll < up) { b.stage = 1; log(ownerOf(g, b), g.year, 'log.itStage1', {}, 'good'); }
        else if (roll < up + fail && b.age >= 1) { b.closed = true; out[b.id] = { revenue: 0, profit, fine: 0, closed: true }; log(ownerOf(g, b), g.year, 'log.itFailed', {}, 'bad'); b.age++; continue; }
      } else if (st === 1) {
        revenue = 4000000 * m.cpi * (0.7 + 0.6 * r.next()) * (0.6 + 0.4 * eFrac);
        profit = revenue * 0.4;
        const up = clamp(0.06 + 0.04 * (prof - 3) + 0.04 * (lang - 2) + boom, 0.02, 0.3);
        if (r.chance(up)) { b.stage = 2; log(ownerOf(g, b), g.year, 'log.itStage2', {}, 'good'); }
        else if (r.chance(0.07)) { b.stage = 0; }
      } else {
        revenue = 15000000 * m.cpi * (0.7 + 0.6 * r.next());
        profit = revenue * 0.45;
      }
      profit -= revenue * t.tax;
    } else {
      const comp = 1 / (1 + 0.22 * competitors(g, b));
      const demand = Math.pow(m.demand, t.beta) * sectorMult(m, b.type) * (b.location === 'village' ? LOCATIONS.village.demand / 0.6 * 0.7 : b.location === 'osh' ? 0.9 : 1);
      const ramp = b.age === 0 ? t.ramp : 1;
      const noise = Math.max(0.2, 1 + r.normal(0, t.vol));
      const rubF = 1 + (t.rubExposure ?? 0) * (m.rub / BASE.rub - 1);
      const lvR = b.level === 2 ? 1.8 : 1, lvF = b.level === 2 ? 1.6 : 1;
      let agro = 1;
      if (t.tags?.includes('agro')) {
        const owner = ownerOf(g, b);
        if (m.flags.drought && owner?.flags.irrigation) agro = 1 / (m.flags['sec:greenhouse'] ?? 1);
      }
      revenue = t.rev * 12 * lvR * demand * q * comp * ramp * noise * m.cpi * rubF * agro;
      const fxRatio = realFx(m);
      // ~60% of an FX move is passed on to customers within the year
      const varEff = t.varCost * (1 + (t.fxExposure ?? 0) * 0.4 * (fxRatio - 1));
      let costs = revenue * varEff + t.fixed * 12 * lvF * m.cpi * (b.fixedMult ?? 1) + (b.hiredManager ? HIRED_MANAGER_COST * 12 * m.cpi : 0);
      if (t.tags?.includes('depreciates')) costs += 0.1 * t.cost * m.cpi;
      const taxRate = t.tax * (b.gray ? 0.3 : 1);
      profit = revenue - costs - revenue * taxRate;
      if (b.gray) {
        const audit = 0.1 + (m.flags.taxControl ? 0.12 : 0);
        if (r.chance(audit)) {
          fine = 3 * revenue * t.tax * 0.7;
          profit -= fine;
          const mgr = g.players.find(p => p.id === b.managerId);
          if (mgr) { mgr.reputation = clamp(mgr.reputation - 8, 0, 100); log(mgr, g.year, 'log.taxFine', { amount: Math.round(fine) }, 'bad'); }
        }
      }
      if (r.chance(0.015)) {
        const loss = 0.25 * t.cost * m.cpi;
        profit -= loss;
        log(ownerOf(g, b), g.year, 'log.bizDisaster', { type: b.type, amount: Math.round(loss) }, 'bad');
      }
    }
    b.lastRevenue = revenue;
    b.lastProfit = profit;
    // valuation uses smoothed profit: buyers price a business on its track record, not one lucky year
    b.profitAvg = b.age === 0 || b.profitAvg === undefined ? profit : 0.5 * b.profitAvg + 0.5 * profit;
    b.cumProfit += profit;
    b.lossYears = profit < 0 ? b.lossYears + 1 : 0;
    b.age += 1;
    out[b.id] = { revenue, profit, fine };
    if (t.special !== 'it' && b.lossYears >= 3) {
      b.closed = true;
      out[b.id].closed = true;
      const liq = 0.3 * t.cost * m.cpi;
      for (const o of b.owners) {
        const p = g.players.find(x => x.id === o.playerId);
        if (p) { p.cash += liq * o.share; log(p, g.year, 'log.bizBankrupt', { type: b.type, amount: Math.round(liq * o.share) }, 'bad'); }
      }
      feed(g, 'feed.bizClosed', { a: ownerOf(g, b)?.name ?? '?', type: b.type });
    }
  }
  return out;
}

function ownerOf(g: GameState, b: Business) {
  const top = [...b.owners].sort((a, c) => c.share - a.share)[0];
  return g.players.find(p => p.id === (b.managerId ?? top?.playerId)) ?? g.players.find(p => p.id === top?.playerId)!;
}
