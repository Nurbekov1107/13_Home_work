import type { Rng } from './rng';
import type { GameState, Player, SkillKey, StatKey, T } from './types';
import { clamp, log } from './util';

export interface Ctx { g: GameState; p: Player; r: Rng; params: Record<string, number | string> }

export const M = (c: Ctx, base: number) => Math.round((base * c.g.macro.cpi) / 1000) * 1000;
export const num = (c: Ctx, k: string) => Number(c.params[k] ?? 0);
/** Spend money: cash first, then savings deposit. A remaining shortfall becomes negative cash (covered at year end). */
export function pay(c: Ctx, amount: number) {
  const a = Math.round(amount);
  const fromCash = Math.min(Math.max(0, c.p.cash), a);
  const fromDep = Math.min(c.p.deposit, a - fromCash);
  c.p.cash -= a - fromDep;
  c.p.deposit -= fromDep;
}
/** Option availability: requirement + affordability. Default options are obligations and can always be chosen. */
export function optionOk(c: Ctx, o: OptionDef): boolean {
  if (o.req && !o.req(c)) return false;
  if (!o.cost || o.default || o.debtOk) return true;
  return o.cost(c) <= Math.max(0, c.p.cash) + c.p.deposit + 0.5;
}
export function gain(c: Ctx, amount: number) { c.p.cash += Math.round(amount); }
export function st(c: Ctx, key: StatKey, d: number) { c.p[key] = clamp(c.p[key] + d, 0, 100); }
export function happy(c: Ctx, d: number) { c.p.eventHappy += d; }
export function xp(c: Ctx, skill: SkillKey, n: number) { c.p.xp[skill] += n; }
export function sched(c: Ctx, inYears: number, eventId: string, params?: Record<string, number | string>) {
  c.p.scheduled.push({ year: c.g.year + inYears, eventId, params: params ?? { ...c.params } });
}
export function note(c: Ctx, key: string, params?: Record<string, number | string>, tone?: 'good' | 'bad' | 'info') { log(c.p, c.g.year, key, params, tone); }
export function decide(c: Ctx, type: string, amount: number, ref?: string) { c.p.decisions.push({ year: c.g.year, type, amount: Math.round(amount), ref }); }

export interface OptionDef {
  id: string;
  label: T;
  hint?: T;
  fin?: { level: number; text: T };   // revealed with Finance skill ≥ level
  cost?: (c: Ctx) => number;          // visible money cost
  req?: (c: Ctx) => boolean;
  debtOk?: boolean;                   // may be chosen without enough savings
  recurring?: (c: Ctx) => number;     // extra yearly cost this option commits to (for AI & UI)
  default?: boolean;
  ai?: { risk?: number; ethic?: number; status?: number };
  apply: (c: Ctx) => void;
}

export interface EventDef {
  id: string;
  cat: 'family' | 'work' | 'money' | 'health' | 'social' | 'biz' | 'abroad' | 'scam';
  title: T;
  text: T;
  w: (c: Ctx) => number;              // weight (0 = not eligible)
  gen?: (c: Ctx) => Record<string, number | string>;
  options: OptionDef[];
  scheduledOnly?: boolean;
}
