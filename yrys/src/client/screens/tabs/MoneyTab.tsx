import { useState } from 'react';
import { LOCATIONS } from '../../../engine/index';
import type { Housing, LocationId } from '../../../engine/index';
import type { GameApi } from '../../store';
import { Card, Confirm, KV, MoneyInput, Seg } from '../../ui';
import { annuity, INSTRUMENTS, LOCS, pct, PROPERTY_KINDS } from '../../util';

const INC = ['salary', 'spouse', 'business', 'rent', 'interest', 'side'] as const;
const EXP = ['living', 'housing', 'kids', 'loans', 'car', 'study', 'network', 'abroad', 'insurance', 'otherExp'] as const;
type LoanKind = 'consumer' | 'micro' | 'business' | 'agro';
const LOAN_MAX_YEARS: Record<LoanKind, number> = { consumer: 5, micro: 2, business: 7, agro: 5 };
type PropKind = 'apartment' | 'house' | 'land' | 'commercial';

export function MoneyTab({ g }: { g: GameApi }) {
  const v = g.view!;
  const me = v.me!;
  const { t, money } = g.tr;
  const d = me.derived;
  const b = d.budget;
  const [dep, setDep] = useState(0);
  return (
    <>
      <Card title={t('money.wallet')}>
        <KV k={t('money.cash')} v={money(me.cash)} cls={me.cash < 0 ? 'bad' : ''} />
        <KV k={`${t('money.deposit')} (${t('money.rate', { r: pct(v.rates.deposit, 1) })})`} v={money(me.deposit)} />
        <KV k={t('money.nw')} v={money(d.netWorth)} />
        <KV k={`${t('money.nw')} ${t('money.nwReal')}`} v={money(d.netWorthReal)} />
        <div className="stack" style={{ marginTop: 10, gap: 8 }}>
          <MoneyInput id="dep" tr={g.tr} value={dep} onChange={setDep} max={Math.max(me.cash, me.deposit)} />
          <div className="row">
            <button className="btn teal" disabled={!dep || dep > me.cash} onClick={() => { g.act({ t: 'deposit', amount: dep }); setDep(0); }}>{t('money.toDeposit')}</button>
            <button className="btn ghost" disabled={!dep || dep > me.deposit} onClick={() => { g.act({ t: 'withdraw', amount: dep }); setDep(0); }}>{t('money.fromDeposit')}</button>
          </div>
          <p className="muted">{t('money.depositHint')}</p>
        </div>
      </Card>

      <Card title={t('money.budget')}>
        <div className="grid2">
          <div>{INC.filter(k => Math.round(b[k]) !== 0).map(k => <KV key={k} k={t('b.' + k)} v={money(b[k] / 12)} />)}<KV k={t('year.income')} v={money(b.income / 12)} cls="good" /></div>
          <div>{EXP.filter(k => Math.round(b[k]) !== 0).map(k => <KV key={k} k={t('b.' + k)} v={money(b[k] / 12)} />)}<KV k={t('year.expenses')} v={money(b.expenses / 12)} cls="bad" /></div>
        </div>
        <KV k={`${t('year.net')}, ${t('common.perMonth')}`} v={money(b.net / 12)} cls={b.net >= 0 ? 'good' : 'bad'} />
        <KV k={t('money.coverage')} v={pct(Math.min(9.99, d.coverage))} />
        {b.net < 0 && <p className="bad" style={{ marginTop: 6 }}>{t('money.deficit')}</p>}
      </Card>

      <Loans g={g} />
      <Invest g={g} />
      <Property g={g} />
      <Cars g={g} />
      <HousingCard g={g} />
      <Card title={t('money.insurance')}>
        <label className="row" style={{ flexWrap: 'nowrap' }}><input type="checkbox" style={{ width: 22, height: 22, flex: 'none' }} checked={me.insurance.health} onChange={e => g.act({ t: 'insurance', health: e.target.checked })} /><span>{t('money.healthIns')} · {money(30000 * v.macro.cpi * (me.married ? 2 : 1))} {t('common.perYear')}</span></label>
        <label className="row" style={{ flexWrap: 'nowrap', marginTop: 8 }}><input type="checkbox" style={{ width: 22, height: 22, flex: 'none' }} checked={me.insurance.property} onChange={e => g.act({ t: 'insurance', property: e.target.checked })} /><span>{t('money.propIns')} · 0,3% {t('money.ofValue')}</span></label>
      </Card>
      <Donate g={g} />
    </>
  );
}

function Loans({ g }: { g: GameApi }) {
  const v = g.view!;
  const me = v.me!;
  const { t, money } = g.tr;
  const [kind, setKind] = useState<LoanKind>('consumer');
  const [amount, setAmount] = useState(0);
  const [years, setYears] = useState(2);
  const [rep, setRep] = useState<Record<string, number>>({});
  const rate = v.rates[kind];
  const pay = annuity(amount, rate, Math.min(years, LOAN_MAX_YEARS[kind]));
  return (
    <Card title={t('money.loans')} right={<span className="pill">{t('money.dsr', { v: pct(me.derived.dsr) })}</span>}>
      {me.loans.length === 0 && <p className="muted">{t('money.noLoans')}</p>}
      <div className="list">
        {me.loans.map(l => (
          <div key={l.id} className="item">
            <div>
              <b>{t('loan.' + l.kind)}</b> <span className="muted">{pct(l.rate, 1)} · {t('money.left', { n: l.yearsLeft })}</span>
              <div className="muted">{money(l.principal)} · {t('money.payment', { v: money(l.payment) })}{l.lenderId ? ` · ${v.players.find(p => p.id === l.lenderId)?.name ?? ''}` : ''}</div>
            </div>
            {l.kind === 'p2p' ? (
              <div className="row" style={{ flex: 'none' }}>
                <button className="btn small" disabled={me.cash < 1} onClick={() => g.act({ t: 'repay', loanId: l.id, amount: Math.min(me.cash, l.principal) })}>{t('money.repay')}</button>
                <Confirm tr={g.tr} label={t('people.default')} cls="btn ghost small" onYes={() => g.act({ t: 'p2pDefault', loanId: l.id })} />
              </div>
            ) : (
              <div className="row" style={{ flex: 'none', maxWidth: 220 }}>
                <input aria-label={t('money.amount')} inputMode="numeric" style={{ width: 110 }} value={rep[l.id] ? rep[l.id].toLocaleString('ru-RU') : ''} placeholder={money(Math.min(me.cash, l.principal))} onChange={e => setRep({ ...rep, [l.id]: Number(e.target.value.replace(/\D/g, '')) || 0 })} />
                <button className="btn small" disabled={me.cash < 1} onClick={() => { g.act({ t: 'repay', loanId: l.id, amount: rep[l.id] || Math.min(me.cash, l.principal) }); setRep({ ...rep, [l.id]: 0 }); }}>{t('money.repay')}</button>
              </div>
            )}
          </div>
        ))}
      </div>
      <details style={{ marginTop: 10 }}>
        <summary>{t('money.takeLoan')}</summary>
        <div className="stack" style={{ marginTop: 8 }}>
          <Seg options={(['consumer', 'micro', 'business', 'agro'] as LoanKind[]).map(k => ({ v: k, l: t('loan.' + k) }))} value={kind} onChange={k => { setKind(k); setYears(Math.min(years, LOAN_MAX_YEARS[k])); }} />
          <p className="muted">{t('loanHint.' + kind)} · {pct(rate, 1)}</p>
          <label>{t('money.amount')}<MoneyInput id="loanamt" tr={g.tr} value={amount} onChange={setAmount} presets={[100000, 300000, 1000000].map(x => Math.round(x * v.macro.cpi / 10000) * 10000)} /></label>
          <label>{t('money.years')}<Seg options={Array.from({ length: LOAN_MAX_YEARS[kind] }, (_, i) => ({ v: i + 1, l: String(i + 1) }))} value={Math.min(years, LOAN_MAX_YEARS[kind])} onChange={setYears} /></label>
          {amount > 0 && <p>{t('money.payment', { v: money(pay) })} · {t('money.overpay', { v: money(pay * Math.min(years, LOAN_MAX_YEARS[kind]) - amount) })}</p>}
          <button className="btn" disabled={amount <= 0} onClick={() => { g.act({ t: 'loan', kind, amount, years: Math.min(years, LOAN_MAX_YEARS[kind]) }); setAmount(0); }}>{t('money.takeLoan')}</button>
        </div>
      </details>
    </Card>
  );
}

function Invest({ g }: { g: GameApi }) {
  const v = g.view!;
  const me = v.me!;
  const { t, money } = g.tr;
  const [kind, setKind] = useState<(typeof INSTRUMENTS)[number]>('usd');
  const [amount, setAmount] = useState(0);
  const holding = me.assets.find(a => a.kind === kind);
  const needFin = kind === 'stocks' && me.skills.fin < 1;
  return (
    <Card title={t('money.invest')}>
      {INSTRUMENTS.map(k => {
        const a = me.assets.find(x => x.kind === k);
        if (!a) return null;
        const roi = a.costBasis > 0 ? a.proceeds / a.costBasis - 1 : 0;
        return <KV key={k} k={t('asset.' + k)} v={<>{money(a.proceeds)} <span className={roi >= 0 ? 'good' : 'bad'}>({roi >= 0 ? '+' : ''}{pct(roi)})</span></>} />;
      })}
      <div className="stack" style={{ marginTop: 8 }}>
        <Seg options={INSTRUMENTS.map(k => ({ v: k, l: t('asset.' + k) }))} value={kind} onChange={setKind} />
        <p className="muted">{t('instr.' + kind)} · {t('money.spread', { v: pct(v.prices.spreads[kind], 1) })}</p>
        {needFin && <p className="bad">{t('err.needFin')}</p>}
        <MoneyInput id="inv" tr={g.tr} value={amount} onChange={setAmount} max={Math.max(me.cash, holding?.proceeds ?? 0)} />
        <div className="row">
          <button className="btn teal" disabled={!amount || amount > me.cash || needFin} onClick={() => { g.act({ t: 'buyInstrument', kind, amount }); setAmount(0); }}>{t('money.buy')}</button>
          <button className="btn ghost" disabled={!amount || !holding} onClick={() => { g.act({ t: 'sellInstrument', kind, amount: Math.min(amount, holding!.proceeds) }); setAmount(0); }}>{t('money.sell')}</button>
        </div>
      </div>
    </Card>
  );
}

function Property({ g }: { g: GameApi }) {
  const v = g.view!;
  const me = v.me!;
  const { t, money } = g.tr;
  const [kind, setKind] = useState<PropKind>('apartment');
  const [loc, setLoc] = useState<LocationId>(me.location);
  const [size, setSize] = useState(v.prices.sizes.apartment[0].size);
  const [fin, setFin] = useState<'cash' | 'mortgage' | 'gik'>('cash');
  const [down, setDown] = useState(0);
  const [asHome, setAsHome] = useState(me.housing !== 'own');
  const sizes = v.prices.sizes[kind];
  const sz = sizes.some(s => s.size === size) ? size : sizes[0].size;
  const unit = v.prices.property[loc][kind];
  const price = Math.round(sz * unit * (1 + v.prices.fee));
  const minDown = Math.ceil(price * (fin === 'gik' ? 0.1 : 0.2) / 1000) * 1000;
  const loanYears = fin === 'gik' ? 20 : 15;
  const monthly = fin === 'cash' ? 0 : annuity(price - Math.max(down, minDown), fin === 'gik' ? v.rates.gik : v.rates.mortgage, loanYears) / 12;
  const locs = kind === 'commercial' ? LOCS.filter(l => l !== 'village') : LOCS;
  const owned = me.assets.filter(a => (PROPERTY_KINDS as readonly string[]).includes(a.kind));
  const canHome = kind === 'apartment' || kind === 'house';
  const ok = fin === 'cash' ? me.cash >= price : (Math.max(down, minDown) <= me.cash && kind !== 'land');
  return (
    <Card title={t('money.property')}>
      {owned.length === 0 && <p className="muted">{t('common.none')}</p>}
      <div className="list">
        {owned.map(a => (
          <div key={a.id} className="item">
            <div>
              <b>{t('asset.' + a.kind)}</b> <span className="muted">{a.location ? g.tr.tt(LOCATIONS[a.location as LocationId].name) : ''} · {Math.round(a.units)} {a.kind === 'land' ? t('unit.sotka') : t('unit.m2')}</span>
              <div className="muted">{money(a.valueNow)}{a.isHome ? ' · ' + t('money.home') : ''}{a.rented ? ' · ' + t('money.rented') : ''}{a.kind === 'newbuild' ? ' · ' + (a.frozen ? t('money.frozen') : t('money.completes', { y: 2026 + (a.completeYear ?? 0) })) : ''}</div>
            </div>
            <div className="row" style={{ flex: 'none', maxWidth: 260, justifyContent: 'flex-end' }}>
              {!a.isHome && ['apartment', 'house', 'commercial'].includes(a.kind) && <button className="btn ghost small" onClick={() => g.act({ t: 'rentOut', assetId: a.id, value: !a.rented })}>{a.rented ? t('money.stopRent') : t('money.rentOut')}</button>}
              {!a.isHome && (a.kind === 'apartment' || a.kind === 'house') && <button className="btn ghost small" onClick={() => g.act({ t: 'moveHome', housing: 'own', assetId: a.id })}>{t('money.liveHere')}</button>}
              {!(a.kind === 'newbuild' && a.frozen) && <Confirm tr={g.tr} cls="btn small" label={t('money.sellFor', { v: money(a.proceeds) })} onYes={() => g.act({ t: 'sellAsset', assetId: a.id })} />}
            </div>
          </div>
        ))}
        {me.assets.filter(a => ['scam', 'startup', 'receivable', 'npcShare', 'livestock'].includes(a.kind)).map(a => (
          <div key={a.id} className="item">
            <div><b>{t('asset.' + a.kind)}</b>{a.kind === 'livestock' ? ` · ${Math.round(a.units)}` : ''}<div className="muted">{money(a.valueNow)}</div></div>
            {(a.kind === 'scam' || a.kind === 'npcShare' || a.kind === 'livestock') && <Confirm tr={g.tr} cls="btn ghost small" label={a.kind === 'scam' ? t('money.withdrawScam') : t('money.sell')} onYes={() => g.act({ t: 'sellAsset', assetId: a.id })} />}
          </div>
        ))}
      </div>
      <details style={{ marginTop: 10 }}>
        <summary>{t('money.buyProperty')}</summary>
        <div className="stack" style={{ marginTop: 8 }}>
          <Seg options={(['apartment', 'house', 'land', 'commercial'] as PropKind[]).map(k => ({ v: k, l: t('asset.' + k) }))} value={kind} onChange={k => { setKind(k); if (k === 'land') setFin('cash'); if (k === 'commercial' && loc === 'village') setLoc('bishkek'); }} />
          <Seg options={locs.map(l => ({ v: l, l: g.tr.tt(LOCATIONS[l].name) }))} value={loc} onChange={setLoc} />
          {sizes.length > 1 && <Seg options={sizes.map(s => ({ v: s.size, l: `${s.size} ${t('unit.m2')}` }))} value={sz} onChange={setSize} />}
          <KV k={t('money.value')} v={money(price)} />
          <p className="muted">{t('money.unitPrice', { v: money(unit) })} {kind === 'land' ? t('unit.perSotka') : t('unit.perM2')} · {t('money.feeNote', { v: pct(v.prices.fee) })}</p>
          {kind !== 'land' && <Seg options={(['cash', 'mortgage', 'gik'] as const).map(f => ({ v: f, l: t('fin.' + f) }))} value={fin} onChange={setFin} />}
          {fin === 'gik' && <p className="muted">{t('money.gikNote')}</p>}
          {fin !== 'cash' && <>
            <label>{t('money.down')} <span className="muted">({t('money.minDown', { v: money(minDown) })})</span><MoneyInput id="down" tr={g.tr} value={down} onChange={setDown} presets={[minDown, Math.round(price * 0.5 / 1000) * 1000].filter(x => x <= me.cash)} /></label>
            <p>{t('money.mortgagePay', { v: money(monthly), n: loanYears, r: pct(fin === 'gik' ? v.rates.gik : v.rates.mortgage, 1) })}</p>
          </>}
          {canHome && <label className="row" style={{ flexWrap: 'nowrap' }}><input type="checkbox" style={{ width: 22, height: 22, flex: 'none' }} checked={asHome} onChange={e => setAsHome(e.target.checked)} /><span>{t('money.asHome')}</span></label>}
          <button className="btn" disabled={!ok} onClick={() => g.act({ t: 'buyProperty', kind, location: loc, size: sz, finance: kind === 'land' ? 'cash' : fin, down: fin === 'cash' ? 0 : Math.max(down, minDown), asHome: canHome && asHome })}>{t('money.buy')}</button>
        </div>
      </details>
    </Card>
  );
}

function Cars({ g }: { g: GameApi }) {
  const v = g.view!;
  const me = v.me!;
  const { t, money } = g.tr;
  const [model, setModel] = useState(v.prices.cars[0].id);
  const [fin, setFin] = useState<'cash' | 'loan'>('cash');
  const car = v.prices.cars.find(c => c.id === model)!;
  const minDown = Math.ceil(car.price * 0.2 / 1000) * 1000;
  const mine = me.assets.filter(a => a.kind === 'car');
  return (
    <Card title={t('money.cars')}>
      {mine.map(a => (
        <div key={a.id} className="item">
          <div><b>{v.prices.cars.find(c => c.id === a.model)?.name ?? t('asset.car')}</b><div className="muted">{money(a.valueNow)}</div></div>
          <Confirm tr={g.tr} cls="btn ghost small" label={t('money.sellFor', { v: money(a.proceeds) })} onYes={() => g.act({ t: 'sellAsset', assetId: a.id })} />
        </div>
      ))}
      <details style={{ marginTop: 6 }}>
        <summary>{t('money.buyCar')}</summary>
        <div className="stack" style={{ marginTop: 8 }}>
          <div className="list">{v.prices.cars.map(c => (
            <label key={c.id} className="item" style={{ cursor: 'pointer' }}>
              <span className="row" style={{ flexWrap: 'nowrap' }}><input type="radio" name="car" checked={model === c.id} onChange={() => setModel(c.id)} style={{ width: 20, height: 20, flex: 'none' }} /><span>{c.name}<div className="muted">{t('car.status', { n: c.status })} · {t('car.dep', { v: pct(c.depreciation) })}</div></span></span>
              <b className="num">{money(c.price)}</b>
            </label>
          ))}</div>
          <Seg options={[{ v: 'cash' as const, l: t('fin.cash') }, { v: 'loan' as const, l: t('fin.loan') }]} value={fin} onChange={setFin} />
          {fin === 'loan' && <p className="muted">{t('money.down')}: {money(minDown)} · {t('money.payment', { v: money(annuity(car.price - minDown, v.rates.car, 4)) })} · {pct(v.rates.car, 1)}</p>}
          <p className="muted">{t('car.upkeep', { v: money(60000 * v.macro.cpi + car.price * 0.04) })}</p>
          <button className="btn" disabled={fin === 'cash' ? me.cash < car.price : me.cash < minDown} onClick={() => g.act({ t: 'buyCar', model, finance: fin, down: fin === 'loan' ? minDown : 0 })}>{t('money.buy')}</button>
        </div>
      </details>
    </Card>
  );
}

function HousingCard({ g }: { g: GameApi }) {
  const v = g.view!;
  const me = v.me!;
  const { t, tt } = g.tr;
  const [h, setH] = useState<Housing>(me.housing === 'own' ? 'rentFlat' : me.housing);
  const [loc, setLoc] = useState<LocationId>(me.location);
  const opts: Housing[] = loc === 'village' ? ['parents', 'rentFlat'] : ['parents', 'rentRoom', 'rentFlat'];
  const changed = h !== me.housing || loc !== me.location;
  return (
    <Card title={t('money.housing')}>
      <p>{t('money.current', { v: `${t('housing.' + me.housing)}, ${tt(LOCATIONS[me.location].name)}` })}{me.abroad ? ` · ${t('employer.' + me.abroad)}` : ''}</p>
      <details>
        <summary>{t('money.move')}</summary>
        <div className="stack" style={{ marginTop: 8 }}>
          <Seg options={LOCS.map(l => ({ v: l, l: tt(LOCATIONS[l].name) }))} value={loc} onChange={l => { setLoc(l); if (l === 'village' && h === 'rentRoom') setH('rentFlat'); }} />
          <Seg options={opts.map(x => ({ v: x, l: t('housing.' + x) }))} value={opts.includes(h) ? h : opts[0]} onChange={setH} />
          <p className="muted">{t('money.moveHint')}</p>
          <Confirm tr={g.tr} cls="btn" disabled={!changed} label={t('money.move')} onYes={() => g.act({ t: 'moveHome', housing: opts.includes(h) ? h : opts[0], location: loc })} />
        </div>
      </details>
    </Card>
  );
}

function Donate({ g }: { g: GameApi }) {
  const me = g.view!.me!;
  const { t } = g.tr;
  const [amount, setAmount] = useState(0);
  const [cause, setCause] = useState('school');
  return (
    <Card title={t('money.donate')}>
      <div className="stack">
        <Seg options={['school', 'hospital', 'mosque', 'sport'].map(c => ({ v: c, l: t('cause.' + c) }))} value={cause} onChange={setCause} />
        <MoneyInput id="don" tr={g.tr} value={amount} onChange={setAmount} max={me.cash} />
        <button className="btn ghost" disabled={!amount || amount > me.cash} onClick={() => { g.act({ t: 'donate', amount, cause }); setAmount(0); }}>{t('money.donateBtn')}</button>
      </div>
    </Card>
  );
}
