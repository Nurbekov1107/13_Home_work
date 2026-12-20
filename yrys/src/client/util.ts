import type { GameView } from '../engine/index';

export type View = GameView;
export type Me = NonNullable<GameView['me']>;

export const pct = (x: number, d = 0) => `${(x * 100).toFixed(d).replace('.', ',')}%`;

export function annuity(P: number, r: number, n: number): number {
  if (P <= 0 || n <= 0) return 0;
  if (r === 0) return P / n;
  return (P * r) / (1 - Math.pow(1 + r, -n));
}

export const INSTRUMENTS = ['gold', 'stocks', 'crypto', 'usd'] as const;
export const PROPERTY_KINDS = ['apartment', 'house', 'land', 'commercial', 'newbuild'] as const;
export const LOCS = ['bishkek', 'osh', 'village'] as const;

export function myBusinesses(v: View) {
  return v.businesses.filter(b => !b.closed && b.owners.some(o => o.playerId === v.you));
}

export function playerSlot(v: View, id: string) {
  return Math.max(0, v.players.findIndex(p => p.id === id));
}

export function playerName(v: View, id?: string) {
  return v.players.find(p => p.id === id)?.name ?? '—';
}

/** Which sheet the user dismissed for which year (persisted so reloads don't re-open it). */
export const seen = {
  get(k: string) { try { return localStorage.getItem('yrys.seen.' + k); } catch { return null; } },
  set(k: string, v: string) { try { localStorage.setItem('yrys.seen.' + k, v); } catch { /* storage disabled */ } },
};
