import { CAREER_MULT, LAYOFF_BASE } from './data/professions';
import type { Rng } from './rng';
import type { GameState, JobOffer, Player } from './types';
import { clamp, feed, log, nextId } from './util';

interface OfferTpl {
  id: string;
  w: (g: GameState, p: Player) => number;
  make: (g: GameState, p: Player, r: Rng) => Omit<JobOffer, 'id' | 'label'>;
}

const lvl = (p: Player) => p.job?.level ?? 1;

const OFFERS: OfferTpl[] = [
  { id: 'it_junior', w: (g, p) => (p.job?.track !== 'it' && p.flags.bootcamp && p.skills.lang >= 1 ? 1.5 : 0),
    make: () => ({ track: 'it', level: 1, base: 85000, employer: 'local', energy: 6, location: 'bishkek', needsMove: true }) },
  { id: 'it_better', w: (g, p) => (p.job?.track === 'it' && p.job.employer === 'local' && p.skills.prof > lvl(p) ? 0.8 + (g.macro.flags.itBoom ? 0.6 : 0) : 0),
    make: (g, p) => ({ track: 'it', level: Math.min(5, lvl(p) + 1), base: 85000, employer: 'local', energy: 6, location: 'bishkek', needsMove: true }) },
  { id: 'it_remote', w: (g, p) => ((p.job?.track === 'it' || p.flags.bootcamp) && p.skills.prof >= 3 && p.skills.lang >= 3 && p.job?.employer !== 'remote' ? 1 + (g.macro.flags.itBoom ? 0.8 : 0) : 0),
    make: (g, p) => ({ track: 'it', level: Math.max(1, Math.min(5, (p.job?.track === 'it' ? lvl(p) : 1))), base: 1250, employer: 'remote', energy: 6, location: p.location }) },
  { id: 'private_clinic', w: (g, p) => (p.job?.track === 'doctor' && p.skills.prof >= 3 && p.job.base < 60000 ? 1 : 0),
    make: (g, p) => ({ track: 'doctor', level: lvl(p), base: 62000, employer: 'local', energy: 6, location: p.location === 'village' ? 'osh' : p.location, needsMove: p.location === 'village' }) },
  { id: 'bank_job', w: (g, p) => (p.job?.track !== 'bank' && p.skills.fin >= 2 && p.location !== 'village' ? 0.8 : 0),
    make: (g, p) => ({ track: 'bank', level: 1, base: 62000, employer: 'local', energy: 6, location: p.location }) },
  { id: 'gov_post', w: (g, p) => (p.job?.track !== 'gov' && p.reputation >= 55 && p.skills.prof >= 1 ? 0.6 + (p.reputation - 55) / 40 : 0),
    make: (g, p) => ({ track: 'gov', level: p.reputation >= 72 ? 2 : 1, base: 42000, employer: 'local', energy: 6, location: p.location }) },
  { id: 'teacher_post', w: (g, p) => (p.job?.track !== 'teacher' && p.skills.prof >= 2 && p.skills.lang >= 1 ? 0.4 : 0),
    make: (g, p) => ({ track: 'teacher', level: 1, base: 36000, employer: 'local', energy: 5, location: p.location }) },
  { id: 'manager_job', w: (g, p) => (p.job?.track !== 'manager' && (p.skills.biz >= 3 || (p.skills.prof >= 3 && lvl(p) >= 3)) ? 0.8 : 0),
    make: (g, p) => ({ track: 'manager', level: p.skills.biz >= 4 ? 2 : 1, base: 70000, employer: 'local', energy: 6, location: p.location === 'village' ? 'bishkek' : p.location, needsMove: p.location === 'village' }) },
  { id: 'service_job', w: (g, p) => (!p.job ? 3 : 0),
    make: (g, p) => ({ track: 'service', level: 1, base: 35000, employer: 'local', energy: 6, location: p.location }) },
  { id: 'russia', w: (g, p) => (!p.abroad && !p.flags.travelBan && (p.job?.base ?? 0) < 60000 && p.job?.employer !== 'remote' ? (p.location === 'village' ? 1.5 : 0.5) : 0),
    make: () => ({ track: 'construction', level: 1, base: 100000, employer: 'russia', energy: 8, location: 'village', cost: 60000 }) },
  { id: 'korea', w: (g, p) => (!p.abroad && !p.flags.travelBan && p.skills.lang >= 2 && p.age <= 38 && (p.job?.base ?? 0) < 70000 && p.job?.employer !== 'remote' ? 0.8 : 0),
    make: () => ({ track: 'construction', level: 1, base: 2000, employer: 'korea', energy: 8, location: 'village', cost: 180000 }) },
  { id: 'taxi_job', w: (g, p) => (!p.job && p.assets.some(a => a.kind === 'car') ? 1.5 : 0),
    make: (g, p) => ({ track: 'taxi', level: 1, base: 52000, employer: 'self', energy: 6, location: p.location }) },
];

export function generateJobOffers(g: GameState, p: Player, r: Rng): JobOffer[] {
  const crisisFactor = g.macro.phase === 'crisis' ? 0.5 : g.macro.phase === 'slowdown' ? 0.75 : 1;
  const out: JobOffer[] = [];
  const pool = OFFERS.filter(o => o.w(g, p) > 0);
  const n = !p.job ? 2 : r.chance(0.55 * crisisFactor) ? 1 : 0;
  const used = new Set<string>();
  for (let i = 0; i < n; i++) {
    const tpl = r.weighted(pool.filter(o => !used.has(o.id)), o => o.w(g, p) * (o.id === 'service_job' ? 1 : crisisFactor));
    if (!tpl) break;
    used.add(tpl.id);
    const o = tpl.make(g, p, r);
    if (o.cost) o.cost = Math.round(o.cost * g.macro.cpi);
    out.push({ ...o, id: nextId(g, 'J'), label: tpl.id });
  }
  return out;
}

/** Promotion & layoff roll at year end. */
export function careerStep(g: GameState, p: Player, r: Rng) {
  const j = p.job;
  if (!j) { p.stats.yearsUnemployed++; return; }
  if (j.employer === 'self' && j.track !== 'taxi') return;
  const phaseAdj = { boom: 0.05, growth: 0, slowdown: -0.04, crisis: -0.08 }[g.macro.phase];
  if (j.level < 5 && p.skills.prof >= j.level && j.track !== 'trade' && j.track !== 'farm') {
    const repW = j.track === 'gov' ? 0.006 : 0.002;
    let pr = 0.16 + 0.07 * (p.skills.prof - j.level) + 0.04 * p.plan.overtime + (p.flags.promoBoost ?? 0) + (p.reputation - 50) * repW + phaseAdj - (p.health < 40 ? 0.1 : 0);
    if (j.partTime) pr *= 0.4;
    pr = clamp(pr, 0.02, 0.6);
    if (r.chance(pr)) {
      j.level += 1;
      log(p, g.year, 'log.promoted', { level: j.level }, 'good');
      p.eventHappy += 4;
      feed(g, 'feed.promoted', { a: p.name, level: j.level }, p.id);
      p.decisions.push({ year: g.year, type: 'career:promotion', amount: 0 });
    }
  }
  p.flags.promoBoost = 0;
  const base = LAYOFF_BASE[j.track] ?? 0.04;
  if (base > 0) {
    let pl = base * g.macro.layoffMult * (1 - 0.12 * p.plan.overtime) * (p.flags.layoffShield ? 0.5 : 1) * (p.skills.prof > j.level ? 0.7 : 1);
    if (j.employer === 'russia' && g.macro.flags.migrationTighten) pl *= 1.5;
    if (r.chance(pl)) {
      log(p, g.year, 'log.laidOff', {}, 'bad');
      feed(g, 'feed.laidOff', { a: p.name }, p.id);
      p.stress = clamp(p.stress + 15, 0, 100);
      p.eventHappy -= 6;
      p.decisions.push({ year: g.year, type: 'career:laidOff', amount: 0 });
      if (p.abroad) { p.abroadYears += 0; p.abroad = null; }
      p.job = null;
    }
  }
  p.flags.layoffShield = 0;
}

export function careerMult(track: JobOffer['track'], level: number) {
  return CAREER_MULT[track][Math.max(0, Math.min(4, level - 1))];
}
