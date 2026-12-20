import type { Action, BotStrategyId, GameConfig, GameView } from '../engine/index';

export interface HistoryItem {
  code: string; createdAt: number; updatedAt: number; phase: string; year: number; years: number;
  players: { name: string; isBot: boolean; you: boolean; rank?: number; total?: number }[];
  token: string;
}

export type ClientMsg =
  | { type: 'create'; name: string; deviceId: string; config?: Partial<GameConfig> }
  | { type: 'join'; code: string; name: string; deviceId: string }
  | { type: 'resume'; code: string; token: string }
  | { type: 'action'; action: Action }
  | { type: 'lobby'; op: 'addBot'; strategy?: BotStrategyId }
  | { type: 'lobby'; op: 'remove'; playerId: string }
  | { type: 'lobby'; op: 'start' }
  | { type: 'lobby'; op: 'config'; config: Partial<GameConfig> }
  | { type: 'host'; op: 'botify'; playerId: string }
  | { type: 'host'; op: 'forceNext' }
  | { type: 'history'; deviceId: string }
  | { type: 'leave' }
  | { type: 'ping' };

export type ServerMsg =
  | { type: 'joined'; code: string; token: string; playerId: string }
  | { type: 'state'; view: GameView }
  | { type: 'error'; key: string; ref?: string }
  | { type: 'result'; ok: boolean; error?: string; info?: Record<string, unknown>; ref?: string }
  | { type: 'history'; items: HistoryItem[] }
  | { type: 'left' }
  | { type: 'pong'; t: number };

export const MAX_MSG_BYTES = 32 * 1024;
export const NAME_MAX = 24;
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_LEN = 5;
