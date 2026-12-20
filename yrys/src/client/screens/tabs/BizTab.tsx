import { useState } from 'react';
import { BUSINESS_BY_ID, LOCATIONS } from '../../../engine/index';
import type { LocationId } from '../../../engine/index';
import type { GameApi } from '../../store';
import { Card, Confirm, KV, MoneyInput, Seg } from '../../ui';
import { myBusinesses, pct, playerName } from '../../util';

export function BizTab({ g }: { g: GameApi }) {
  const v = g.view!;
  const me = v.me!;
  const { t, tt, money } = g.tr;
  const mine = myBusinesses(v);
  const [open, setOpen] = useState<string | null>(null);
  const [loc, setLoc] = useState<LocationId>(me.location);
  const [loan, setLoan] = useState(0);
  return (
    <>
      <Card title={t('biz.mine')}>
        {mine.length === 0 && <p className="muted">{t('biz.none')}</p>}
        <p className="muted">{t('biz.energyHint')}</p>
        <div className="stack">
          {mine.map(b => {
            const def = BUSINESS_BY_ID[b.type];
            const share = b.myShare ?? 0;
            const boss = share >= 0.5 || b.managerId === v.you;
            const expandCost = Math.round(def.cost * 0.8 * v.macro.cpi);
            return (
              <article key={b.id} className="card" style={{ boxShadow: 'none' }}>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <h3 style={{ margin: 0 }}>{tt(def.name)}</h3>
                  <span className="row" style={{ flex: 'none', gap: 4 }}>
                    <span className="pill">{tt(LOCATIONS[b.location as LocationId].name)}</span>
                    {share < 1 && <span className="pill gold">{t('biz.share', { v: pct(share) })}</span>}
                    {b.level > 1 && <span className="pill teal">×1.8</span>}
                    {b.gray && <span className="pill red">{t('biz.grayOn')}</span>}
                  </span>
                </div>
                {b.owners.length > 1 && <p className="muted">{t('biz.partners')}: {b.owners.map(o => `${playerName(v, o.playerId)} ${pct(o.share)}`).join(', ')}</p>}
                <KV k={`${t('biz.revenue')} ${t('biz.lastYear')}`} v={money(b.lastRevenue ?? 0)} />
                <KV k={`${t('biz.profit')} ${t('biz.lastYear')}`} v={money(b.lastProfit ?? 0)} cls={(b.lastProfit ?? 0) >= 0 ? 'good' : 'bad'} />
                <KV k={t('biz.cum')} v={money(b.cumProfit ?? 0)} cls={(b.cumProfit ?? 0) >= 0 ? 'good' : 'bad'} />
                <KV k={t('biz.invested')} v={money(b.invested ?? 0)} />
                <KV k={t('biz.value')} v={money(b.value ?? 0)} />
                <KV k={t('biz.quality')} v={pct(b.quality ?? 0)} />
                {def.special === 'it' && <KV k={t('biz.stage', { v: b.stage ?? 0 })} v="" />}
                <p className="muted">{b.hiredManager ? t('biz.hired') : b.managerId === v.you ? t('biz.self') : t('biz.managedBy', { name: playerName(v, b.managerId) })} · {tt(def.desc)}</p>
                {boss && (
                  <div className="row" style={{ marginTop: 8 }}>
                    <button className="btn ghost small" onClick={() => g.act({ t: 'bizManage', bizId: b.id, hiredManager: !b.hiredManager })}>{b.hiredManager ? t('biz.selfManage') : t('biz.hire')}</button>
                    <button className="btn ghost small" onClick={() => g.act({ t: 'bizManage', bizId: b.id, gray: !b.gray })}>{b.gray ? t('biz.white') : t('biz.gray')}</button>
                    {b.level < 2 && b.age >= 1 && def.special !== 'it' && <Confirm tr={g.tr} cls="btn ghost small" disabled={me.cash < expandCost} label={t('biz.expandCost', { v: money(expandCost) })} onYes={() => g.act({ t: 'bizManage', bizId: b.id, expand: true })} />}
                  </div>
                )}
                <div className="row" style={{ marginTop: 8 }}>
                  <Confirm tr={g.tr} cls="btn small" label={t('biz.sellFor', { v: money((b.value ?? 0) * share * 0.95) })} onYes={() => g.act({ t: 'sellBusiness', bizId: b.id })} />
                  {share >= 0.5 && <Confirm tr={g.tr} cls="btn ghost small" label={t('biz.closeFor', { v: money(0.3 * def.cost * v.macro.cpi * share) })} onYes={() => g.act({ t: 'closeBusiness', bizId: b.id })} />}
                </div>
              </article>
            );
          })}
        </div>
      </Card>

      <Card title={t('biz.open')}>
        <p className="muted">{t('biz.openHint')}</p>
        <div className="list">
          {v.prices.businesses.map(bt => {
            const def = BUSINESS_BY_ID[bt.id];
            const sel = open === bt.id;
            const lc = bt.locs.includes(loc) ? loc : (bt.locs[0] as LocationId);
            const skillLock = bt.special === 'it' && bt.extraSkill && me.skills[bt.extraSkill.skill] < bt.extraSkill.level;
            return (
              <div key={bt.id} style={{ borderBottom: '1px solid var(--line)', padding: '10px 0' }}>
                <button className="opt" style={{ width: '100%', background: sel ? 'var(--bg2)' : 'transparent' }} aria-expanded={sel} onClick={() => { setOpen(sel ? null : bt.id); setLoan(0); }}>
                  <div className="row" style={{ justifyContent: 'space-between' }}><b>{tt(def.name)}</b><b className="num" style={{ flex: 'none' }}>{money(bt.cost)}</b></div>
                  <div className="meta"><span>{tt(def.desc)}</span></div>
                  <div className="meta"><span>{t('biz.energy')}: {bt.energy}</span><span>{t('biz.skill', { v: bt.minBiz })}</span>{bt.extraSkill && <span>{t('skill.' + bt.extraSkill.skill)} {bt.extraSkill.level}+</span>}</div>
                </button>
                {sel && (
                  <div className="stack" style={{ marginTop: 8 }}>
                    <label>{t('biz.where')}<Seg options={bt.locs.map(l => ({ v: l as LocationId, l: tt(LOCATIONS[l as LocationId].name) }))} value={lc} onChange={setLoc} /></label>
                    <label>{t('biz.loan')} <span className="muted">({t('biz.loanMax')})</span><MoneyInput id={'bl' + bt.id} tr={g.tr} value={loan} onChange={x => setLoan(Math.min(x, Math.floor(bt.cost * 0.5)))} max={Math.floor(bt.cost * 0.5)} /></label>
                    {skillLock && <p className="bad">{t('err.skill')}</p>}
                    {me.skills.biz < bt.minBiz && <p className="muted">{t('biz.lowSkill')}</p>}
                    <button className="btn gold" disabled={!!skillLock || me.cash + loan < bt.cost} onClick={() => { g.act({ t: 'openBusiness', type: bt.id, location: lc, loan }); setOpen(null); }}>{t('biz.openBtn')}</button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Card>
    </>
  );
}
