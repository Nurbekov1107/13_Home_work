import type { GameRow, PlayerRow } from './core';

const mean = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
const sd = (a: number[]) => { const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))); };
const q = (a: number[], p: number) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const pct = (x: number) => (x * 100).toFixed(1) + '%';
const k = (x: number) => (x / 1e6).toFixed(2) + 'M';
function gini(a: number[]) { const s = [...a].map(x => Math.max(0, x)).sort((x, y) => x - y); const n = s.length; const tot = s.reduce((t, x) => t + x, 0); if (!tot) return 0; let c = 0; s.forEach((x, i) => { c += (2 * (i + 1) - n - 1) * x; }); return c / (n * tot); }

/** Share of variance in `y` explained by grouping (eta squared). */
function eta2(rows: PlayerRow[], key: (r: PlayerRow) => string, y: (r: PlayerRow) => number) {
  const all = rows.map(y); const m = mean(all); const sst = all.reduce((s, v) => s + (v - m) ** 2, 0);
  const groups: Record<string, number[]> = {};
  for (const r of rows) (groups[key(r)] ??= []).push(y(r));
  const ssb = Object.values(groups).reduce((s, g) => s + g.length * (mean(g) - m) ** 2, 0);
  return sst ? ssb / sst : 0;
}

function table(rows: PlayerRow[], key: (r: PlayerRow) => string) {
  const groups: Record<string, PlayerRow[]> = {};
  for (const r of rows) (groups[key(r)] ??= []).push(r);
  return Object.entries(groups).map(([name, g]) => {
    const winShare = g.filter(r => r.rank === 1).length / g.length;
    const expectedWin = mean(g.map(r => 1 / r.nPlayers));
    return {
      name, n: g.length,
      total: mean(g.map(r => r.total)), totalSd: sd(g.map(r => r.total)),
      win: winShare, winIndex: winShare / expectedWin, rank: mean(g.map(r => (r.rank - 1) / (r.nPlayers - 1))),
      gainMed: q(g.map(r => r.gainReal), 0.5), gainP10: q(g.map(r => r.gainReal), 0.1), gainP90: q(g.map(r => r.gainReal), 0.9),
      lossShare: g.filter(r => r.gainReal < 0).length / g.length,
      bankrupt: g.filter(r => r.bankrupt).length / g.length, emergency: g.filter(r => r.emergency > 0).length / g.length,
      pill: Object.fromEntries(['capital', 'freedom', 'health', 'family', 'respect', 'happiness'].map(p => [p, mean(g.map(r => r.pillars[p]))])),
      ach: mean(g.map(r => r.achievements)), burn: mean(g.map(r => r.burnouts)), divorce: g.filter(r => r.divorced).length / g.length,
      biz: mean(g.map(r => r.bizEver)), abroad: mean(g.map(r => r.abroadYears)), scam: g.filter(r => r.scamLost > 0).length / g.length,
      fi: g.filter(r => r.coverage >= 1).length / g.length,
    };
  }).sort((a, b) => b.total - a.total);
}

export function analyze(rows: PlayerRow[], games: GameRow[]) {
  const L: string[] = [];
  const byStrat = table(rows, r => r.strategy);
  const byProf = table(rows, r => r.profession);
  const byGoal = table(rows, r => r.goal);
  L.push('=== BY STRATEGY (total score; winIndex 1.0 = fair share) ===');
  L.push('strategy      n     total±sd     win   wIdx  rank  gainMed   p10      p90     loss%  bankr  emerg  FI    ach  biz  abroad  cap fre hea fam res hap');
  for (const t of byStrat) L.push(`${t.name.padEnd(12)} ${String(t.n).padStart(5)} ${t.total.toFixed(0).padStart(5)}±${t.totalSd.toFixed(0).padEnd(4)} ${pct(t.win).padStart(6)} ${t.winIndex.toFixed(2)} ${t.rank.toFixed(2)} ${k(t.gainMed).padStart(7)} ${k(t.gainP10).padStart(7)} ${k(t.gainP90).padStart(7)} ${pct(t.lossShare).padStart(6)} ${pct(t.bankrupt).padStart(6)} ${pct(t.emergency).padStart(6)} ${pct(t.fi).padStart(5)} ${t.ach.toFixed(1)} ${t.biz.toFixed(1)} ${t.abroad.toFixed(1).padStart(5)}  ${Object.values(t.pill).map(v => v.toFixed(0).padStart(3)).join(' ')}`);
  L.push('\n=== BY PROFESSION (start conditions) ===');
  const stratMean: Record<string, number> = Object.fromEntries(byStrat.map(t => [t.name, t.total]));
  const resid = (g: PlayerRow[]) => mean(g.map(r => r.total - stratMean[r.strategy]));
  for (const t of byProf) L.push(`${t.name.padEnd(12)} n=${String(t.n).padStart(5)} total=${t.total.toFixed(0)} resid=${resid(rows.filter(r => r.profession === t.name)).toFixed(0).padStart(4)} winIdx=${t.winIndex.toFixed(2)} gainMed=${k(t.gainMed)} loss=${pct(t.lossShare)} bankr=${pct(t.bankrupt)} ach=${t.ach.toFixed(1)} | ${Object.entries(t.pill).map(([p, v]) => p.slice(0, 3) + ' ' + v.toFixed(0)).join(' ')}`);
  L.push('\n=== BY GOAL ===');
  for (const t of byGoal) L.push(`${t.name.padEnd(12)} n=${String(t.n).padStart(5)} total=${t.total.toFixed(0)} resid=${resid(rows.filter(r => r.goal === t.name)).toFixed(0).padStart(4)} winIdx=${t.winIndex.toFixed(2)} ach=${t.ach.toFixed(2)}`);

  const e2 = {
    strategy: eta2(rows, r => r.strategy, r => r.total),
    profession: eta2(rows, r => r.profession, r => r.total),
    goal: eta2(rows, r => r.goal, r => r.total),
    strategyXprof: eta2(rows, r => r.strategy + '|' + r.profession, r => r.total),
  };
  L.push(`\n=== VARIANCE OF TOTAL SCORE EXPLAINED (eta²) ===\nstrategy ${pct(e2.strategy)} | profession ${pct(e2.profession)} | goal ${pct(e2.goal)} | strategy×profession ${pct(e2.strategyXprof)} | residual (luck+interaction) ~${pct(1 - e2.strategyXprof)}`);

  const ginis = games.map(gm => gini(rows.filter(r => r.game === gm.game).map(r => r.nwEndReal)));
  const giniAll = gini(rows.map(r => r.nwEndReal));
  const recover = rows.filter(r => r.minNwReal < 0 && r.minNwYear <= 8);
  const recovered = recover.filter(r => r.nwEndReal > 0);
  const winners = rows.filter(r => r.rank === 1);
  const topPillar: Record<string, number> = {};
  for (const w of winners) { const tp = Object.entries(w.pillars).sort((a, b) => b[1] - a[1])[0][0]; topPillar[tp] = (topPillar[tp] ?? 0) + 1; }
  L.push('\n=== WEALTH & FAIRNESS ===');
  L.push(`Gini of final real net worth: within game mean ${mean(ginis).toFixed(2)}, all players ${giniAll.toFixed(2)}`);
  L.push(`Final real NW: p10 ${k(q(rows.map(r => r.nwEndReal), 0.1))} | median ${k(q(rows.map(r => r.nwEndReal), 0.5))} | p90 ${k(q(rows.map(r => r.nwEndReal), 0.9))} | max ${k(Math.max(...rows.map(r => r.nwEndReal)))}`);
  L.push(`Real gain: share negative ${pct(rows.filter(r => r.gainReal < 0).length / rows.length)} | bankrupt ${pct(rows.filter(r => r.bankrupt).length / rows.length)} | any emergency loan ${pct(rows.filter(r => r.emergency > 0).length / rows.length)} | lost home ${pct(rows.filter(r => r.homeLost).length / rows.length)}`);
  L.push(`Recovery: ${recover.length} players had negative NW by year 8; ${pct(recovered.length / Math.max(1, recover.length))} ended positive`);
  L.push(`Score spread: total p10 ${q(rows.map(r => r.total), 0.1).toFixed(0)} | median ${q(rows.map(r => r.total), 0.5).toFixed(0)} | p90 ${q(rows.map(r => r.total), 0.9).toFixed(0)}; winner margin median ${q(games.map(gm => { const t = rows.filter(r => r.game === gm.game).map(r => r.total).sort((a, b) => b - a); return t[0] - t[1]; }), 0.5).toFixed(0)}`);
  L.push(`Winner's strongest pillar: ${Object.entries(topPillar).map(([p, c]) => `${p} ${pct(c / winners.length)}`).join(', ')}`);
  L.push(`Distinct winning strategies: ${new Set(winners.map(w => w.strategy)).size}/10; distinct winning goals: ${new Set(winners.map(w => w.goal)).size}/8`);

  L.push('\n=== MACRO ===');
  L.push(`crisis years/game ${mean(games.map(g => g.crisis)).toFixed(2)} | boom ${mean(games.map(g => g.boom)).toFixed(2)} | avg inflation ${pct(mean(games.map(g => g.inflAvg)))} | FX ratio median ${q(games.map(g => g.fxRatio), 0.5).toFixed(2)} p90 ${q(games.map(g => g.fxRatio), 0.9).toFixed(2)} | Bishkek RE real ratio median ${q(games.map(g => g.reRealRatio), 0.5).toFixed(2)} | CPI x${mean(games.map(g => g.cpi)).toFixed(2)}`);
  const newsTot: Record<string, number> = {};
  for (const g of games) for (const [n, c] of Object.entries(g.news)) newsTot[n] = (newsTot[n] ?? 0) + c;
  L.push('news per game: ' + Object.entries(newsTot).sort((a, b) => b[1] - a[1]).map(([n, c]) => `${n} ${(c / games.length).toFixed(2)}`).join(', '));
  L.push(`avg ms/game ${mean(games.map(g => g.ms)).toFixed(0)}`);

  const bz: Record<string, { n: number; closed: number; roi: number[]; hired: number }> = {};
  for (const g of games) for (const b of g.biz) { const x = (bz[b.type] ??= { n: 0, closed: 0, roi: [], hired: 0 }); x.n++; if (b.closed) x.closed++; x.roi.push(b.roi); if (b.hired) x.hired++; }
  L.push('\n=== BUSINESSES OPENED IN GAME (nominal cum. profit / invested / year) ===');
  for (const [t, x] of Object.entries(bz).sort((a, b) => b[1].n - a[1].n)) L.push(`${t.padEnd(11)} n=${String(x.n).padStart(5)} closed=${pct(x.closed / x.n)} roiMed=${pct(q(x.roi, 0.5))} p10=${pct(q(x.roi, 0.1))} p90=${pct(q(x.roi, 0.9))} hired=${pct(x.hired / x.n)}`);
  // Outliers / exploits
  const top = [...rows].sort((a, b) => b.nwEndReal - a.nwEndReal).slice(0, 5);
  L.push('\n=== TOP-5 NET WORTH (exploit check) ===');
  for (const r of top) L.push(`${r.seed} ${r.strategy}/${r.profession} NW ${k(r.nwEndReal)} start ${k(r.nwStartReal)} biz ${r.bizEver} total ${r.total.toFixed(0)}`);

  return { text: L.join('\n'), summary: { byStrat, byProf, byGoal, eta2: e2, gini: { withinGame: mean(ginis), all: giniAll }, games: games.length, players: rows.length } };
}
