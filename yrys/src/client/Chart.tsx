import { useEffect, useMemo, useRef, useState } from 'react';
import type { Tr } from './i18n';
import { SERIES } from './ui';

export interface Series { id: string; name: string; slot: number; points: { x: number; y: number }[]; highlight?: boolean }

const H = 230, PL = 54, PT = 12, PB = 26;

function niceTicks(min: number, max: number, n = 4): number[] {
  const span = max - min || 1;
  const step0 = span / n;
  const mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const step = [1, 2, 2.5, 5, 10].map(f => f * mag).find(s => span / s <= n) ?? 10 * mag;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(v);
  return out;
}

/** Multi-series line chart with crosshair tooltip, legend and end labels (≤4 series). */
export function LineChart({ series, tr, label }: { series: Series[]; tr: Tr; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const ref = useRef<SVGSVGElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(640);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.max(280, Math.round(el.clientWidth))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const PR = series.length <= 4 ? 64 : 14;
  const xs = useMemo(() => Array.from(new Set(series.flatMap(s => s.points.map(p => p.x)))).sort((a, b) => a - b), [series]);
  const ys = series.flatMap(s => s.points.map(p => p.y));
  const yMin = Math.min(0, ...ys), yMax = Math.max(1, ...ys);
  const ticks = niceTicks(yMin, yMax);
  const lo = Math.min(yMin, ticks[0]), hi = Math.max(yMax, ticks[ticks.length - 1]);
  const sx = (x: number) => PL + ((x - xs[0]) / Math.max(1, xs[xs.length - 1] - xs[0])) * (W - PL - PR);
  const sy = (y: number) => PT + (1 - (y - lo) / (hi - lo || 1)) * (H - PT - PB);
  const direct = series.length <= 4;
  // end labels: spread vertically to avoid collisions
  const ends = series.map(s => ({ s, y: sy(s.points[s.points.length - 1]?.y ?? 0) })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 14) ends[i].y = ends[i - 1].y + 14;
  const onMove = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    let best = 0;
    xs.forEach((x, i) => { if (Math.abs(sx(x) - px) < Math.abs(sx(xs[best]) - px)) best = i; });
    setHover(best);
  };
  const hx = hover !== null ? xs[hover] : null;
  return (
    <div style={{ position: 'relative' }} ref={wrap}>
      {series.length >= 2 && (
        <div className="legend" style={{ marginBottom: 6 }}>
          {series.map(s => <span key={s.id}><i style={{ background: SERIES(s.slot), height: s.highlight ? 4 : 3 }} />{s.name}</span>)}
        </div>
      )}
      <svg ref={ref} className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} onPointerMove={onMove} onPointerLeave={() => setHover(null)} style={{ touchAction: 'pan-y', height: H }}>
        {ticks.map(tk => <g key={tk}><line className="grid" x1={PL} x2={W - PR} y1={sy(tk)} y2={sy(tk)} /><text x={PL - 6} y={sy(tk) + 4} textAnchor="end">{tr.money(tk)}</text></g>)}
        {xs.filter((_, i) => { const every = Math.ceil(xs.length / Math.max(2, Math.floor((W - PL - PR) / 46))); return i % every === 0 || i === xs.length - 1; }).map(x => <text key={x} x={sx(x)} y={H - 8} textAnchor="middle">{x}</text>)}
        {lo < 0 && <line x1={PL} x2={W - PR} y1={sy(0)} y2={sy(0)} stroke="var(--ink2)" strokeWidth={1} />}
        {series.map(s => (
          <polyline key={s.id} fill="none" stroke={SERIES(s.slot)} strokeWidth={s.highlight ? 3 : 2} strokeLinejoin="round" strokeLinecap="round"
            points={s.points.map(p => `${sx(p.x)},${sy(p.y)}`).join(' ')} />
        ))}
        {direct && ends.map(({ s, y }) => <text key={s.id} x={W - PR + 6} y={y + 4} style={{ fill: 'var(--ink)', fontWeight: s.highlight ? 700 : 400 }}>{s.name.slice(0, 10)}</text>)}
        {hx !== null && <>
          <line x1={sx(hx)} x2={sx(hx)} y1={PT} y2={H - PB} stroke="var(--ink2)" strokeDasharray="3 3" />
          {series.map(s => { const p = s.points.find(q => q.x === hx); return p ? <circle key={s.id} cx={sx(hx)} cy={sy(p.y)} r={4.5} fill={SERIES(s.slot)} stroke="var(--card)" strokeWidth={2} /> : null; })}
        </>}
      </svg>
      {hx !== null && (
        <div className="tip" style={{ left: `clamp(0px, calc(${(sx(hx) / W) * 100}% - 70px), calc(100% - 170px))`, top: 30 }}>
          <b>{hx}</b>
          {series.map(s => ({ s, p: s.points.find(q => q.x === hx) })).filter(x => x.p).sort((a, b) => b.p!.y - a.p!.y).map(({ s, p }) => (
            <div key={s.id} className="row" style={{ gap: 6, flexWrap: 'nowrap' }}><i style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 3, background: SERIES(s.slot), flex: 'none' }} /><span style={{ flex: 1 }}>{s.name}</span><b className="num">{tr.money(p!.y)}</b></div>
          ))}
        </div>
      )}
      <button className="btn ghost small" style={{ marginTop: 6 }} onClick={() => setTable(!table)} aria-expanded={table}>{tr.t(table ? 'chart.hideTable' : 'chart.table')}</button>
      {table && (
        <div className="hscroll"><table className="tbl"><thead><tr><th />{series.map(s => <th key={s.id}>{s.name}</th>)}</tr></thead>
          <tbody>{xs.map(x => <tr key={x}><th>{x}</th>{series.map(s => <td key={s.id} className="num">{tr.money(s.points.find(p => p.x === x)?.y ?? 0)}</td>)}</tr>)}</tbody></table></div>
      )}
    </div>
  );
}
