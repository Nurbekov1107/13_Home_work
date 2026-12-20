/* Monte Carlo balance simulation. Usage: npx tsx src/sim/run.ts [games=2000] [workers=4] [out=docs/sim-results.json] */
import { fork } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { playGame, type GameRow, type PlayerRow } from './core';
import { analyze } from './analyze';

const isWorker = process.env.SIM_WORKER === '1';

if (isWorker) {
  const [from, to] = [Number(process.env.SIM_FROM), Number(process.env.SIM_TO)];
  const rows: PlayerRow[] = []; const games: GameRow[] = [];
  for (let i = from; i < to; i++) {
    try { const r = playGame(i, { seedPrefix: process.env.SIM_PREFIX }); rows.push(...r.rows); games.push(r.game); }
    catch (e) { process.stderr.write(`game ${i} failed: ${(e as Error).stack}\n`); }
  }
  process.send!({ rows, games }, () => process.exit(0));
} else {
  const N = Number(process.argv[2] ?? 2000);
  const W = Number(process.argv[3] ?? 4);
  const out = process.argv[4];
  const prefix = process.argv[5] ?? 'sim';
  const t0 = Date.now();
  const self = fileURLToPath(import.meta.url);
  const per = Math.ceil(N / W);
  const parts = await Promise.all(Array.from({ length: W }, (_, w) => new Promise<{ rows: PlayerRow[]; games: GameRow[] }>((res, rej) => {
    const c = fork(self, [], { env: { ...process.env, SIM_WORKER: '1', SIM_FROM: String(w * per), SIM_TO: String(Math.min(N, (w + 1) * per)), SIM_PREFIX: prefix }, execArgv: ['--import', 'tsx'] });
    c.on('message', m => res(m as { rows: PlayerRow[]; games: GameRow[] }));
    c.on('exit', code => code && rej(new Error('worker exit ' + code)));
  })));
  const rows = parts.flatMap(p => p.rows); const games = parts.flatMap(p => p.games);
  const report = analyze(rows, games);
  console.log(report.text);
  console.log(`\n${games.length} games, ${rows.length} player-games in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  if (out) writeFileSync(out, JSON.stringify(report.summary, null, 1));
}
