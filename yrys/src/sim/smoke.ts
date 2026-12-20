import { addBot, createGame, startGame, viewFor } from '../engine/index';
import { checkAdvance } from '../engine/game';
import { netWorth } from '../engine/finance';
const seed = process.argv[2] ?? 'smoke1';
const g = createGame({ id: 'g1', code: 'ABCD', seed, hostId: 'h', hostName: 'Host', now: 0 });
g.players = [];
const ids = ['conservative', 'aggressive', 'entrepreneur', 'careerist', 'spender', 'disciplined'] as const;
for (const s of ids) addBot(g, s);
g.hostId = g.players[0].id;
startGame(g, 0);
console.log('phase', g.phase, 'year', g.year);
let guard = 0;
while (g.phase === 'year' && guard++ < 40) {
  // bots set ready in runBot; act triggers advance; here force via checkAdvance

  if (!checkAdvance(g, 0)) { console.log('stuck', g.players.map(p => [p.name, p.ready, p.pending.length])); break; }
  console.log('Y', g.year, g.macro.phase, 'infl', (g.macro.inflation * 100).toFixed(1), 'fx', g.macro.fx.toFixed(1), g.players.map(p => `${p.name}:${Math.round(netWorth(g, p) / g.macro.cpi / 1000)}k`).join(' '));
}
console.log(JSON.stringify(g.final?.results.map(r => ({ n: g.players.find(p => p.id === r.playerId)?.bot, t: Math.round(r.total), p: r.pillars })), null, 0));
const v = viewFor(g, g.players[0].id);
console.log('view bytes', JSON.stringify(v).length, 'state bytes', JSON.stringify(g).length);
