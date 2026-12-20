import { useState, type ReactNode } from 'react';
import type { Tr } from './i18n';

export const SERIES = (slot: number) => `var(--s${(slot % 8) + 1})`;

export function Avatar({ name, slot, small }: { name: string; slot: number; small?: boolean }) {
  return <span className={'avatar' + (small ? ' sm' : '')} style={{ background: SERIES(slot) }} aria-hidden="true">{(name || '?').trim().charAt(0).toUpperCase()}</span>;
}

export function Card({ title, children, className, right }: { title?: ReactNode; children: ReactNode; className?: string; right?: ReactNode }) {
  return (
    <section className={'card ' + (className ?? '')}>
      {(title || right) && <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8, flexWrap: 'nowrap', alignItems: 'flex-start' }}>{title && <h3 style={{ margin: 0, flex: '1 1 auto' }}>{title}</h3>}{right && <span style={{ flex: 'none' }}>{right}</span>}</div>}
      {children}
    </section>
  );
}

export function Meter({ label, value, color }: { label: string; value: number; color?: 'red' | 'gold' }) {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className="meter"><span>{label}</span><div className={'bar ' + (color ?? '')}><i style={{ width: v + '%' }} /></div><b className="num" style={{ textAlign: 'right' }}>{v}</b></div>
  );
}

export function KV({ k, v, cls }: { k: ReactNode; v: ReactNode; cls?: string }) {
  return <div className="kv"><span>{k}</span><b className={cls}>{v}</b></div>;
}

export function Stepper({ value, onChange, min = 0, max = 10, label }: { value: number; onChange: (v: number) => void; min?: number; max?: number; label: string }) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" aria-label="−" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min}>−</button>
      <b className="num">{value}</b>
      <button type="button" aria-label="+" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max}>+</button>
    </div>
  );
}

export function Seg<T extends string | number>({ options, value, onChange, label }: { options: { v: T; l: string }[]; value: T; onChange: (v: T) => void; label?: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map(o => <button key={String(o.v)} type="button" aria-pressed={o.v === value} onClick={() => onChange(o.v)}>{o.l}</button>)}
    </div>
  );
}

/** Amount input with quick presets; value in som. */
export function MoneyInput({ value, onChange, max, tr, id, presets }: { value: number; onChange: (v: number) => void; max?: number; tr: Tr; id: string; presets?: number[] }) {
  const ps = presets ?? (max && max > 0 ? [0.25, 0.5, 1].map(f => Math.floor((max * f) / 1000) * 1000) : []);
  return (
    <div className="stack" style={{ gap: 6 }}>
      <input id={id} inputMode="numeric" value={value ? value.toLocaleString('ru-RU') : ''} placeholder="0"
        onChange={e => { const n = Number(e.target.value.replace(/\D/g, '')); onChange(Number.isFinite(n) ? n : 0); }} />
      {ps.length > 0 && <div className="row">{ps.filter((x, i, a) => x > 0 && a.indexOf(x) === i).map(x => <button key={x} type="button" className="btn ghost small" onClick={() => onChange(x)}>{tr.money(x)}</button>)}</div>}
    </div>
  );
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  if (!open) return null;
  return (
    <div className="sheet-bg" onClick={onClose} role="presentation">
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()}>
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
          <h2 style={{ margin: 0, flex: '1 1 auto' }}>{title}</h2>
          <button className="btn ghost small" style={{ flex: 'none' }} onClick={onClose} aria-label="×">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Confirm({ label, onYes, tr, cls = 'btn small', disabled }: { label: string; onYes: () => void; tr: Tr; cls?: string; disabled?: boolean }) {
  const [ask, setAsk] = useState(false);
  if (!ask) return <button className={cls} disabled={disabled} onClick={() => setAsk(true)}>{label}</button>;
  return <span className="row" style={{ flex: 'none' }}><button className="btn small" onClick={() => { setAsk(false); onYes(); }}>{tr.t('common.yes')}</button><button className="btn ghost small" onClick={() => setAsk(false)}>{tr.t('common.no')}</button></span>;
}

/** Tunduk — the crown of a yurt; game logo. */
export function Tunduk({ size = 34, color = 'currentColor' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="28" fill="none" stroke={color} strokeWidth="5" />
      <path d="M8 26c8 4 40 4 48 0M8 38c8-4 40-4 48 0M26 8c4 8 4 40 0 48M38 8c-4 8-4 40 0 48" fill="none" stroke={color} strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

export const Icons: Record<string, ReactNode> = {
  year: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="4" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2" /></svg>,
  time: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M13 2 4 14h7l-1 8 9-12h-7z" /></svg>,
  money: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="2" y="6" width="20" height="13" rx="3" /><path d="M16 12h3M2 10h20" /></svg>,
  biz: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M3 10h18l-2-5H5zM5 10v10h14V10M10 20v-5h4v5" /></svg>,
  market: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m14 4 6 6-9 9-6-6zM4 20l4-4M14 4l-2-2M20 10l2 2" /></svg>,
  people: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="9" cy="8" r="3.5" /><path d="M2 20c1-4 4-6 7-6s6 2 7 6M16 4.5a3.5 3.5 0 0 1 0 7M18 14c2 1 3.5 3 4 6" /></svg>,
};
