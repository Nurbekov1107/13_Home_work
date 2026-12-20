/* Year-1 budget per profession before any decisions. */
import { createGame } from '../engine/game';
import { applyProfession, blankPlayer } from '../engine/player';
import { computeBudget, coreExpenses } from '../engine/budget';
import { netWorth } from '../engine/finance';
import { PROFESSIONS } from '../engine/data/professions';
const f = (x: number) => (x / 1000).toFixed(0).padStart(5);
console.log('prof      income salary spouse biz | living kids housing car ins loans | expenses net  NW   net/mo');
for (const pr of PROFESSIONS) {
  const g = createGame({ id: 'b', code: 'B', seed: 'b', hostId: 'x', hostName: 'x', now: 0 });
  const p = blankPlayer('p', 0, 'p', true, 'disciplined'); g.players = [p];
  applyProfession(g, p, pr.id);
  const b = computeBudget(g, p, { bizProfit: Object.fromEntries(g.businesses.map(x => [x.id, x.lastProfit])) });
  console.log(`${pr.id.padEnd(9)} ${f(b.income)} ${f(b.salary)} ${f(b.spouse)} ${f(b.business)} | ${f(b.living)} ${f(b.kids)} ${f(b.housing)} ${f(b.car)} ${f(b.insurance)} ${f(b.loans)} | ${f(b.expenses)} ${f(b.net)} ${f(netWorth(g, p))} ${f(b.net / 12)}  ${p.housing} L${p.lifestyle} kids${p.kids.length} ${p.married ? 'married' : ''}`);
}
