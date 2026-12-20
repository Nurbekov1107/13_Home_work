import { useEffect, useMemo, useState } from 'react';
import type { GameApi } from '../store';
import { Avatar, Icons, KV, Sheet } from '../ui';
import { seen, playerSlot } from '../util';
import { YearTab, YearResultBody } from './tabs/YearTab';
import { TimeTab } from './tabs/TimeTab';
import { MoneyTab } from './tabs/MoneyTab';
import { BizTab } from './tabs/BizTab';
import { MarketTab } from './tabs/MarketTab';
import { PeopleTab } from './tabs/PeopleTab';

type TabId = 'year' | 'time' | 'money' | 'biz' | 'market' | 'people';
const TABS: { id: TabId; icon: keyof typeof Icons }[] = [
  { id: 'year', icon: 'year' }, { id: 'time', icon: 'time' }, { id: 'money', icon: 'money' },
  { id: 'biz', icon: 'biz' }, { id: 'market', icon: 'market' }, { id: 'people', icon: 'people' },
];

function useNow(active: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (!active) return; const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, [active]);
  return now;
}

export function Game({ g }: { g: GameApi }) {
  const v = g.view!;
  const me = v.me!;
  const { t, money } = g.tr;
  const [tab, setTab] = useState<TabId>(() => (seen.get('tab') as TabId) || 'year');
  const [askReady, setAskReady] = useState(false);
  const resKey = `${v.id}:${v.year}`;
  const [resSeen, setResSeen] = useState(() => seen.get('res') === resKey);
  useEffect(() => { setResSeen(seen.get('res') === resKey); }, [resKey]);
  const now = useNow(!!v.deadline);
  const pick = (id: TabId) => { setTab(id); seen.set('tab', id); document.querySelector('.main')?.scrollTo({ top: 0 }); };

  const badges = useMemo(() => ({
    year: me.pending.length,
    market: v.auctions.filter(a => !a.resolved && a.year === v.year && a.myBid === undefined).length + me.privateOffers.filter(o => !o.resolved).length + me.jobOffers.length,
    people: v.deals.filter(d => d.status === 'open' && d.to === v.you).length,
  } as Partial<Record<TabId, number>>), [me, v]);

  const waiting = v.players.filter(p => !p.ready && !p.isBot);
  const showRes = !!me.lastResult && me.lastResult.year === v.year - 1 && !resSeen;
  const closeRes = () => { seen.set('res', resKey); setResSeen(true); };
  const toggleReady = () => {
    if (!me.ready && me.pending.length > 0) { setAskReady(true); return; }
    g.act({ t: 'ready', value: !me.ready });
  };
  const left = v.deadline ? Math.max(0, Math.round((v.deadline - now) / 1000)) : null;
  const d = me.derived;

  return (
    <div className="shell">
      <header className="topbar">
        <div className="l1">
          <span className="yr">{t('top.year', { y: v.year, n: v.years })} · {v.calendarYear}</span>
          <span className="readyrow" aria-label={waiting.length ? t('top.waiting', { names: waiting.map(p => p.name).join(', ') }) : t('top.allReady')}>
            {v.players.map(p => (
              <span key={p.id} title={p.name} className={'dot' + (p.ready ? ' ready' : '') + (!p.connected && !p.isBot ? ' off' : '')} style={{ background: `var(--s${(playerSlot(v, p.id) % 8) + 1})` }}>{p.name.charAt(0).toUpperCase()}</span>
            ))}
          </span>
        </div>
        <div className="chips">
          <span className="pill">{t('top.age', { a: me.age })}</span>
          <span className="pill">{t('money.cash')}: <b className="num">{money(me.cash)}</b></span>
          <span className="pill">{t('money.nw')}: <b className="num">{money(d.netWorth)}</b></span>
          <span className="pill">{t('phase.' + v.macro.phase)}</span>
          {left !== null && <span className="pill" style={left < 30 ? { background: 'var(--gold)', color: '#2a1a00' } : undefined}>{t('top.timer', { s: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` })}</span>}
          {g.status !== 'open' && g.session?.mode === 'online' && <span className="pill" style={{ background: 'var(--gold)', color: '#2a1a00' }}>{t('common.reconnecting')}</span>}
        </div>
      </header>
      <main className="main">
        {me.ready && waiting.length > 0 && <div className="card" role="status" style={{ background: 'var(--bg2)' }}>{t('top.waiting', { names: waiting.map(p => p.name).join(', ') })}</div>}
        {tab === 'year' && <YearTab g={g} onResult={() => { seen.set('res', ''); setResSeen(false); }} />}
        {tab === 'time' && <TimeTab g={g} />}
        {tab === 'money' && <MoneyTab g={g} />}
        {tab === 'biz' && <BizTab g={g} />}
        {tab === 'market' && <MarketTab g={g} />}
        {tab === 'people' && <PeopleTab g={g} />}
      </main>
      <nav className="tabbar" aria-label="tabs">
        <div className="tabbar-in" role="tablist">
          {TABS.map(x => (
            <button key={x.id} role="tab" className="tab" aria-selected={tab === x.id} onClick={() => pick(x.id)}>
              {Icons[x.icon]}<span>{t('tab.' + x.id)}</span>
              {!!badges[x.id] && <span className="badge">{badges[x.id]}</span>}
            </button>
          ))}
          <button className={'readybtn' + (me.ready ? ' on' : '')} onClick={toggleReady} aria-pressed={me.ready}>{me.ready ? '✓ ' + t('top.ready') : t('top.notReady')}</button>
        </div>
      </nav>
      <Sheet open={askReady} onClose={() => setAskReady(false)} title={t('top.notReady')}>
        <p>{t('top.readyHint')}</p>
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn ghost" onClick={() => { setAskReady(false); pick('year'); }}>{t('common.back')}</button>
          <button className="btn gold" onClick={() => { setAskReady(false); g.act({ t: 'ready', value: true }); }}>{t('top.ready')}</button>
        </div>
      </Sheet>
      <Sheet open={showRes} onClose={closeRes} title={t('res.title', { y: v.calendarYear - 1 })}>
        {me.lastResult && <YearResultBody g={g} r={me.lastResult} />}
        <button className="btn gold block" style={{ marginTop: 14 }} onClick={closeRes}>{t('res.close')}</button>
      </Sheet>
    </div>
  );
}

export function PlayerChip({ g, id }: { g: GameApi; id: string }) {
  const v = g.view!;
  const p = v.players.find(x => x.id === id);
  if (!p) return null;
  return <span className="row" style={{ flex: 'none', gap: 6 }}><Avatar name={p.name} slot={playerSlot(v, id)} small />{p.name}</span>;
}
export { KV };
