import { useEffect, useRef, useState } from 'react';
import { BUSINESS_BY_ID, LOCATIONS, PROFESSION_BY_ID, TRACK_NAME } from '../../../engine/index';
import type { Deal, DealSide, LocationId } from '../../../engine/index';
import type { GameApi } from '../../store';
import { Avatar, Card, Confirm, MoneyInput, Seg } from '../../ui';
import { pct, playerName, playerSlot } from '../../util';

export function PeopleTab({ g }: { g: GameApi }) {
  const v = g.view!;
  const { t, tt } = g.tr;
  const isHost = v.hostId === v.you;
  const [dealWith, setDealWith] = useState<string | null>(null);
  return (
    <>
      <Card title={t('people.players')}>
        <div className="list">
          {v.players.map(p => (
            <div key={p.id} className="item">
              <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
                <Avatar name={p.name} slot={playerSlot(v, p.id)} small />
                <div>
                  <b>{p.name}</b> {p.id === v.you && <span className="pill teal">{t('common.you')}</span>} {p.isBot && <span className="pill">{t('people.isBot')}</span>} {!p.connected && !p.isBot && <span className="pill">{t('people.offline')}</span>} {p.ready && <span className="pill gold">✓</span>}
                  <div className="muted">
                    {p.profession ? tt(PROFESSION_BY_ID[p.profession]?.name) : ''} · {t('top.age', { a: p.age })} · {tt(LOCATIONS[p.location as LocationId]?.name)}{p.abroad ? ` (${t('employer.' + p.abroad)})` : ''}
                    {p.job ? ` · ${tt(TRACK_NAME[p.job.track as keyof typeof TRACK_NAME])}, ${t('market.level', { n: p.job.level })}` : ''} · {t('stat.reputation')} {p.reputation}
                  </div>
                  <div className="muted">
                    {t('housing.' + p.housing)}{p.married ? ' · ' + t('people.married') : ''}{p.kids ? ' · ' + t('people.kids', { n: p.kids }) : ''}
                    {p.visible.length > 0 && ' · ' + p.visible.map(a => a.model ? (v.prices.cars.find(c => c.id === a.model)?.name ?? t('asset.car')) : t('asset.' + a.kind)).join(', ')}
                    {p.businesses.length > 0 && ' · ' + p.businesses.map(id => { const b = v.businesses.find(x => x.id === id); return b ? tt(BUSINESS_BY_ID[b.type].name) : ''; }).join(', ')}
                  </div>
                </div>
              </div>
              <div className="row" style={{ flex: 'none' }}>
                {p.id !== v.you && v.config.allowP2P && <button className="btn ghost small" onClick={() => setDealWith(dealWith === p.id ? null : p.id)}>{t('people.deal')}</button>}
                {isHost && p.id !== v.you && !p.isBot && !p.connected && <Confirm tr={g.tr} cls="btn ghost small" label={t('people.botify')} onYes={() => g.host({ type: 'host', op: 'botify', playerId: p.id })} />}
              </div>
            </div>
          ))}
        </div>
        {isHost && <div style={{ marginTop: 8 }}><Confirm tr={g.tr} cls="btn ghost small" label={t('people.forceNext')} onYes={() => g.host({ type: 'host', op: 'forceNext' })} /></div>}
      </Card>
      {dealWith && <DealForm g={g} to={dealWith} onDone={() => setDealWith(null)} />}
      <Deals g={g} />
      <Chat g={g} />
      <Card title={t('people.feed')}>
        <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 4 }}>
          {[...v.feed].reverse().slice(0, 40).map((f, i) => <li key={i}><span className="muted">{2026 + f.year}: </span>{t(f.key, f.params)}</li>)}
        </ul>
      </Card>
    </>
  );
}

function sideText(g: GameApi, s: DealSide, ownerId: string): string {
  const v = g.view!;
  const { t, tt, money } = g.tr;
  const parts: string[] = [];
  if (s.cash) parts.push(money(s.cash));
  const owner = v.players.find(p => p.id === ownerId);
  for (const id of s.assetIds ?? []) {
    const mine = v.me!.assets.find(a => a.id === id);
    const vis = owner?.visible.find(a => a.id === id);
    const kind = mine?.kind ?? vis?.kind;
    parts.push(kind ? t('asset.' + kind) : '?');
  }
  for (const bs of s.bizShares ?? []) {
    const b = v.businesses.find(x => x.id === bs.bizId);
    parts.push(`${b ? tt(BUSINESS_BY_ID[b.type].name) : '?'} ${pct(bs.share)}`);
  }
  return parts.join(' + ') || '—';
}

function dealSummary(g: GameApi, d: Deal): string {
  const { t, money } = g.tr;
  if (d.kind === 'loan' && d.loan) return t('people.loanTerms', { v: money(d.loan.amount), r: pct(d.loan.rate), n: d.loan.years });
  if (d.kind === 'gift') return `${t('deal.gift')}: ${sideText(g, d.give, d.from)}`;
  return `${sideText(g, d.give, d.from)} ⇄ ${sideText(g, d.get, d.to)}`;
}

function Deals({ g }: { g: GameApi }) {
  const v = g.view!;
  const { t } = g.tr;
  const deals = [...v.deals].reverse().slice(0, 20);
  return (
    <Card title={t('people.deals')}>
      {deals.length === 0 && <p className="muted">{t('people.noDeals')}</p>}
      <div className="list">
        {deals.map(d => {
          const incoming = d.to === v.you;
          return (
            <div key={d.id} className="item">
              <div>
                <b>{incoming ? t('people.from', { name: playerName(v, d.from) }) : t('people.toName', { name: playerName(v, d.to) })}</b> <span className="pill">{t('deal.' + d.kind)}</span> <span className={'pill ' + (d.status === 'accepted' ? 'teal' : '')}>{t('deal.' + d.status)}</span>
                <div>{dealSummary(g, d)}</div>
                {d.note && <div className="muted">«{d.note}»</div>}
              </div>
              {d.status === 'open' && (incoming ? (
                <div className="row" style={{ flex: 'none' }}>
                  <button className="btn small teal" onClick={() => g.act({ t: 'dealRespond', dealId: d.id, accept: true })}>{t('people.accept')}</button>
                  <button className="btn small ghost" onClick={() => g.act({ t: 'dealRespond', dealId: d.id, accept: false })}>{t('people.reject')}</button>
                </div>
              ) : <button className="btn small ghost" onClick={() => g.act({ t: 'dealCancel', dealId: d.id })}>{t('people.cancel')}</button>)}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function DealForm({ g, to, onDone }: { g: GameApi; to: string; onDone: () => void }) {
  const v = g.view!;
  const me = v.me!;
  const { t, tt, money } = g.tr;
  const other = v.players.find(p => p.id === to)!;
  const [kind, setKind] = useState<'trade' | 'loan' | 'gift'>('trade');
  const [giveCash, setGiveCash] = useState(0);
  const [getCash, setGetCash] = useState(0);
  const [giveAssets, setGiveAssets] = useState<string[]>([]);
  const [getAssets, setGetAssets] = useState<string[]>([]);
  const [giveShare, setGiveShare] = useState<Record<string, number>>({});
  const [getShare, setGetShare] = useState<Record<string, number>>({});
  const [rate, setRate] = useState(15);
  const [years, setYears] = useState(2);
  const [collateral, setCollateral] = useState('');
  const [note, setNote] = useState('');
  const tradable = me.assets.filter(a => !a.isHome && !['scam', 'startup'].includes(a.kind));
  const theirProps = other.visible.filter(a => a.kind !== 'car' || true);
  const myBiz = v.businesses.filter(b => !b.closed && (b.myShare ?? 0) > 0);
  const theirBiz = v.businesses.filter(b => !b.closed && b.owners.some(o => o.playerId === to));
  const toggle = (arr: string[], id: string, set: (x: string[]) => void) => set(arr.includes(id) ? arr.filter(x => x !== id) : [...arr, id]);
  const shares = (m: Record<string, number>) => Object.entries(m).filter(([, s]) => s > 0).map(([bizId, s]) => ({ bizId, share: s / 100 }));
  const assetLabel = (a: { kind: string; model?: string; location?: string; units: number }) => `${a.model ? (v.prices.cars.find(c => c.id === a.model)?.name ?? '') : t('asset.' + a.kind)}${a.location ? ', ' + tt(LOCATIONS[a.location as LocationId]?.name) : ''}`;
  const submit = () => {
    const give: DealSide = { cash: giveCash || undefined, assetIds: giveAssets.length ? giveAssets : undefined, bizShares: shares(giveShare).length ? shares(giveShare) : undefined };
    const get: DealSide = { cash: getCash || undefined, assetIds: getAssets.length ? getAssets : undefined, bizShares: shares(getShare).length ? shares(getShare) : undefined };
    g.act({ t: 'deal', deal: { to, kind, give: kind === 'loan' ? {} : give, get: kind === 'trade' ? get : {}, loan: kind === 'loan' ? { amount: giveCash, rate: rate / 100, years, collateralAssetId: collateral || undefined } : undefined, note: note || undefined } });
    onDone();
  };
  return (
    <Card title={`${t('people.deal')}: ${other.name}`} right={<button className="btn ghost small" style={{ flex: 'none' }} onClick={onDone}>✕</button>}>
      <div className="stack">
        <Seg options={(['trade', 'loan', 'gift'] as const).map(k => ({ v: k, l: t('deal.' + k) }))} value={kind} onChange={setKind} />
        <p className="muted">{t('people.dealHint')}</p>
        <div>
          <h3>{kind === 'loan' ? t('people.lend') : t('people.give')}</h3>
          <MoneyInput id="gcash" tr={g.tr} value={giveCash} onChange={setGiveCash} max={me.cash} />
          {kind !== 'loan' && tradable.map(a => <label key={a.id} className="row" style={{ flexWrap: 'nowrap', marginTop: 6 }}><input type="checkbox" style={{ width: 20, height: 20, flex: 'none' }} checked={giveAssets.includes(a.id)} onChange={() => toggle(giveAssets, a.id, setGiveAssets)} /><span>{assetLabel(a)} · {money(a.valueNow)}</span></label>)}
          {kind !== 'loan' && myBiz.map(b => <label key={b.id} className="row" style={{ marginTop: 6 }}><span>{tt(BUSINESS_BY_ID[b.type].name)} ({pct(b.myShare ?? 0)}) — %</span><input type="number" min={0} max={Math.round((b.myShare ?? 0) * 100)} style={{ width: 90, flex: 'none' }} value={giveShare[b.id] ?? 0} onChange={e => setGiveShare({ ...giveShare, [b.id]: Math.max(0, Math.min(Math.round((b.myShare ?? 0) * 100), Number(e.target.value) || 0)) })} /></label>)}
        </div>
        {kind === 'trade' && (
          <div>
            <h3>{t('people.get')}</h3>
            <MoneyInput id="gtcash" tr={g.tr} value={getCash} onChange={setGetCash} />
            {theirProps.map(a => <label key={a.id} className="row" style={{ flexWrap: 'nowrap', marginTop: 6 }}><input type="checkbox" style={{ width: 20, height: 20, flex: 'none' }} checked={getAssets.includes(a.id)} onChange={() => toggle(getAssets, a.id, setGetAssets)} /><span>{assetLabel(a)}</span></label>)}
            {theirBiz.map(b => { const s = b.owners.find(o => o.playerId === to)?.share ?? 0; return <label key={b.id} className="row" style={{ marginTop: 6 }}><span>{tt(BUSINESS_BY_ID[b.type].name)} ({pct(s)}) — %</span><input type="number" min={0} max={Math.round(s * 100)} style={{ width: 90, flex: 'none' }} value={getShare[b.id] ?? 0} onChange={e => setGetShare({ ...getShare, [b.id]: Math.max(0, Math.min(Math.round(s * 100), Number(e.target.value) || 0)) })} /></label>; })}
          </div>
        )}
        {kind === 'loan' && (
          <div className="grid2">
            <label>{t('people.loanRate')}<input type="number" min={0} max={100} value={rate} onChange={e => setRate(Math.max(0, Math.min(100, Number(e.target.value) || 0)))} /></label>
            <label>{t('people.loanYears')}<input type="number" min={1} max={10} value={years} onChange={e => setYears(Math.max(1, Math.min(10, Number(e.target.value) || 1)))} /></label>
            <label style={{ gridColumn: '1 / -1' }}>{t('people.collateral')}
              <select value={collateral} onChange={e => setCollateral(e.target.value)}><option value="">{t('common.none')}</option>{other.visible.map(a => <option key={a.id} value={a.id}>{assetLabel(a)}</option>)}</select>
            </label>
          </div>
        )}
        <label>{t('people.note')}<input maxLength={200} value={note} onChange={e => setNote(e.target.value)} /></label>
        <button className="btn gold" disabled={kind === 'loan' ? giveCash <= 0 || giveCash > me.cash : giveCash > me.cash} onClick={submit}>{t('people.propose')}</button>
      </div>
    </Card>
  );
}

function Chat({ g }: { g: GameApi }) {
  const v = g.view!;
  const { t } = g.tr;
  const [text, setText] = useState('');
  const [to, setTo] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.scrollTo({ top: box.current.scrollHeight }); }, [v.chat.length]);
  const send = () => { const s = text.trim(); if (!s) return; g.act({ t: 'chat', text: s, to: to || undefined }); setText(''); };
  return (
    <Card title={t('people.chat')}>
      <div className="chat" ref={box} aria-live="polite">
        {v.chat.length === 0 && <p className="muted">{t('people.chatEmpty')}</p>}
        {v.chat.map(c => (
          <div key={c.id} className={'msg' + (c.from === v.you ? ' mine' : '')}>
            <div className="who">{playerName(v, c.from)}{c.to ? ` → ${playerName(v, c.to)} (${t('people.dm')})` : ''}</div>
            {c.text}
          </div>
        ))}
      </div>
      <div className="row" style={{ marginTop: 8 }}>
        <select aria-label={t('people.to')} value={to} onChange={e => setTo(e.target.value)} style={{ flex: '0 1 120px' }}>
          <option value="">{t('people.all')}</option>
          {v.players.filter(p => p.id !== v.you && !p.isBot).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <input aria-label={t('people.typeMsg')} placeholder={t('people.typeMsg')} maxLength={300} value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') send(); }} style={{ flex: '1 1 160px' }} />
        <button className="btn small" style={{ flex: 'none' }} onClick={send}>{t('people.send')}</button>
      </div>
    </Card>
  );
}
