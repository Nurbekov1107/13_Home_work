import type { GameState, LogEntry, Player } from './types';

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const round = (v: number, step = 1000) => Math.round(v / step) * step;
export const sum = (a: number[]) => a.reduce((s, x) => s + x, 0);

export function nextId(g: GameState, prefix: string): string {
  g.idc += 1;
  return `${prefix}${g.idc.toString(36)}`;
}

export function log(p: Player, year: number, key: string, params?: LogEntry['params'], tone?: LogEntry['tone']) {
  const e: LogEntry = { year, key, params, tone };
  p.log.push(e);
  if (p.log.length > 400) p.log.splice(0, p.log.length - 400);
  return e;
}

export function feed(g: GameState, key: string, params: Record<string, number | string>, playerId?: string) {
  g.feed.push({ year: g.year, key, params, playerId });
  if (g.feed.length > 300) g.feed.splice(0, g.feed.length - 300);
}

export function fmtSom(v: number): string {
  const a = Math.abs(v);
  const s = v < 0 ? '−' : '';
  if (a >= 1e6) return `${s}${(a / 1e6).toFixed(a >= 1e7 ? 1 : 2)} млн`;
  if (a >= 1e3) return `${s}${Math.round(a / 1e3)} тыс.`;
  return `${s}${Math.round(a)}`;
}
