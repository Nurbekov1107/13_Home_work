/* Trace one player's yearly budget. Usage: npx tsx src/sim/trace.ts <profession> <strategy> [seed] */
import { addBot, advance, createGame } from '../engine/game';
import { applyAction } from '../engine/actions';
import { computeBudget } from '../engine/budget';
import { netWorth, totalDebt } from '../engine/finance';
import type { BotStrategyId } from '../engine/types';
const [prof, strat, seed] = [process.argv[2] ?? 'taxi', (process.argv[3] ?? 'disciplined') as BotStrategyId, process.argv[4] ?? 't1'];
const g = createGame({ id: 't', code: 'T', seed, hostId: 'x', hostName: 'x', config: { years: 15 }, now: 0 });
g.players = []; addBot(g, strat); const p = g.players[0]; g.hostId = p.id;
g.phase = 'setup'; p.professionOptions = [prof]; p.goalOptions = ['freedom'];
applyAction(g, p, { t: 'setup', profession: prof, goal: 'freedom' });
const G = await import('../engine/game');
// begin
(G as any).startGame; g.phase = 'setup';
for (const x of g.players) x.setupDone = true;
// replicate maybeBegin
g.phase = 'year'; g.year = 1; p.flags.nwStart = netWorth(g, p);
const R = await import('../engine/resolve'); const B = await import('../engine/bots');
R.startYear(g, 0); B.runBot(g, p);
const f = (x: number) => (x / 1000).toFixed(0).padStart(6);
console.log('yr phase   cash   dep   debt    NW  | salary spouse biz  rent  int  side | living kids house car  ins  loans  abroad other | net  hap  hea  str  fam  life housing job');
while (g.phase === 'year') {
  const b = computeBudget(g, p);
  const line = `${String(g.year).padStart(2)} ${g.macro.phase.padEnd(8)} ${f(p.cash)} ${f(p.deposit)} ${f(totalDebt(p))} ${f(netWorth(g, p))} | ${f(b.salary)} ${f(b.spouse)} ${f(b.business)} ${f(b.rent)} ${f(b.interest)} ${f(b.side)} | ${f(b.living)} ${f(b.kids)} ${f(b.housing)} ${f(b.car)} ${f(b.insurance)} ${f(b.loans)} ${f(b.abroad)} ${f(b.other ?? 0)} | ${f(b.net)} ${p.happiness.toFixed(0).padStart(4)} ${p.health.toFixed(0).padStart(4)} ${p.stress.toFixed(0).padStart(4)} ${p.family.toFixed(0).padStart(4)} ${p.lifestyle} ${p.housing} ${p.job?.track ?? '-'} kids=${p.kids.length} ev=${p.decisions.filter(d => d.year === g.year).map(d => d.type + ':' + Math.round(d.amount / 1000)).join(',')}`;
  console.log(line);
  advance(g, 0, false);
}
console.log(p.log.filter(l => l.tone === 'bad').map(l => `${l.year}:${l.key}`).join(' '));
console.log('final', g.final?.results[0]);
for (const b of g.businesses.filter(b => b.owners.some(o => o.playerId === p.id))) console.log(`biz ${b.type} ${b.location} opened y${b.openedYear} lvl${b.level} closed=${!!b.closed} hired=${b.hiredManager} q=${b.quality.toFixed(2)} invested=${(b.invested / 1e6).toFixed(1)}M lastProfit=${(b.lastProfit / 1e6).toFixed(2)}M cum=${(b.cumProfit / 1e6).toFixed(1)}M share=${b.owners.find(o => o.playerId === p.id)!.share}`);
console.log('cpi', g.macro.cpi.toFixed(2), 'skills', p.skills);
