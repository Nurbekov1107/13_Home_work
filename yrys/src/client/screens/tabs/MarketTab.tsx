import { useState } from 'react';
import { LOCATIONS, OPP_BY_ID, RED_FLAGS, TRACK_NAME } from '../../../engine/index';
import type { LocationId, OfferView } from '../../../engine/index';
import type { GameApi } from '../../store';
import { Card, Confirm, MoneyInput } from '../../ui';
import { playerName } from '../../util';

function Offer({ g, o, children }: { g: GameApi; o: OfferView; children?: React.ReactNode }) {
  const { t, tt, money } = g.tr;
  const tpl = OPP_BY_ID[o.template];
  return (
    <article className="card" style={{ boxShadow: 'none' }}>
      <h3>{tpl ? tt(tpl.title, o.params) : o.template}</h3>
      {tpl && <p>{tt(tpl.text, o.params)}</p>}
      <div className="row" style={{ gap: 6 }}>
        <span className="pill">{o.kind === 'auction' ? t('market.reserve', { v: money(o.price) }) : t('market.price', { v: money(o.price) })}</span>
        {o.estimate ? <span className="pill teal">{t('market.estimate', { a: money(o.estimate[0]), b: money(o.estimate[1]) })}</span> : <span className="pill">{t('market.noEstimate')}</span>}
        {o.trueValue !== undefined && <span className="pill gold">{t('market.trueValue', { v: money(o.trueValue) })}</span>}
      </div>
      {o.redFlags.length > 0 && <div className="fin" style={{ background: 'color-mix(in srgb, var(--bad) 12%, transparent)' }}>⚠ {t('market.redFlags')}: {o.redFlags.map(f => tt(RED_FLAGS[f])).join('; ')}</div>}
      {children}
    </article>
  );
}

function Bid({ g, o }: { g: GameApi; o: OfferView }) {
  const me = g.view!.me!;
  const { t, money } = g.tr;
  const [amt, setAmt] = useState(o.myBid ?? o.price);
  return (
    <div className="stack" style={{ marginTop: 10, gap: 8 }}>
      {o.myBid !== undefined && <p className="good">{t('market.yourBid', { v: money(o.myBid) })}</p>}
      <MoneyInput id={'bid' + o.id} tr={g.tr} value={amt} onChange={setAmt} presets={[o.price, Math.round(o.price * 1.15 / 1000) * 1000, Math.round(o.price * 1.3 / 1000) * 1000]} />
      <div className="row">
        <button className="btn gold" disabled={amt < o.price || amt > me.cash + (o.myBid ?? 0)} onClick={() => g.act({ t: 'bid', auctionId: o.id, amount: amt })}>{t('market.bid')}</button>
        {o.myBid !== undefined && <button className="btn ghost" onClick={() => g.act({ t: 'bid', auctionId: o.id, amount: 0 })}>{t('market.withdraw')}</button>}
      </div>
    </div>
  );
}

export function MarketTab({ g }: { g: GameApi }) {
  const v = g.view!;
  const me = v.me!;
  const { t, tt, money } = g.tr;
  const live = v.auctions.filter(a => !a.resolved && a.year === v.year);
  const past = v.auctions.filter(a => a.resolved);
  const offers = me.privateOffers.filter(o => !o.resolved);
  return (
    <>
      <Card title={t('market.auctions')}>
        <p className="muted">{t('market.auctionHint')}</p>
        {live.length === 0 && <p className="muted">{t('market.none')}</p>}
        <div className="stack">{live.map(o => <Offer key={o.id} g={g} o={o}><Bid g={g} o={o} /></Offer>)}</div>
        {past.length > 0 && (
          <details style={{ marginTop: 10 }}>
            <summary>{t('market.lastYear')}</summary>
            <div className="list" style={{ marginTop: 6 }}>
              {past.map(o => <div key={o.id} className="item" style={{ gridTemplateColumns: '1fr' }}><b>{OPP_BY_ID[o.template] ? tt(OPP_BY_ID[o.template].title, o.params) : o.template}</b><span className="muted">{o.winnerId ? t('market.won', { name: playerName(v, o.winnerId), v: money(o.winBid ?? 0) }) : t('market.noWinner')}{o.trueValue !== undefined ? ' · ' + t('market.trueValue', { v: money(o.trueValue) }) : ''}</span></div>)}
            </div>
          </details>
        )}
      </Card>

      <Card title={t('market.offers')}>
        {offers.length === 0 && <p className="muted">{t('market.none')}</p>}
        <div className="stack">{offers.map(o => (
          <Offer key={o.id} g={g} o={o}>
            <div className="row" style={{ marginTop: 10 }}><Confirm tr={g.tr} cls="btn gold" disabled={me.cash < o.price} label={t('market.take')} onYes={() => g.act({ t: 'buyOffer', offerId: o.id })} /></div>
          </Offer>
        ))}</div>
      </Card>

      <Card title={t('market.jobs')}>
        <div className="item">
          <div>
            <b>{me.job ? `${tt(TRACK_NAME[me.job.track])} · ${t('market.level', { n: me.job.level })}` : t('market.noJob')}</b>
            {me.job && <div className="muted">{t('employer.' + me.job.employer)} · {t('market.salary', { v: money(me.derived.budget.salary / 12) })}</div>}
            {me.abroad && <div className="muted">{t('market.abroad', { c: t('employer.' + me.abroad) })}</div>}
          </div>
          <div className="row" style={{ flex: 'none' }}>
            {me.abroad && <Confirm tr={g.tr} cls="btn ghost small" label={t('market.returnHome')} onYes={() => g.act({ t: 'returnHome' })} />}
            {me.job && !me.abroad && <Confirm tr={g.tr} cls="btn ghost small" label={t('market.quit')} onYes={() => g.act({ t: 'quitJob' })} />}
          </div>
        </div>
        {me.jobOffers.length === 0 && <p className="muted" style={{ marginTop: 8 }}>{t('market.noJobs')}</p>}
        <div className="list">
          {me.jobOffers.map(o => (
            <div key={o.id} className="item">
              <div>
                <b>{t('job.' + o.label)}</b>
                <div className="muted">{tt(TRACK_NAME[o.track])} · {t('market.level', { n: o.level })} · {t('employer.' + o.employer)} · {t('market.energy', { n: o.energy })}</div>
                <div><b className="good">{t('market.salary', { v: money(o.net) })}</b>{o.cost ? <span className="muted"> · {t('market.upfront', { v: money(o.cost) })}</span> : null}{o.needsMove ? <span className="muted"> · {t('market.move')}: {tt(LOCATIONS[o.location as LocationId].name)}</span> : null}</div>
              </div>
              <Confirm tr={g.tr} cls="btn small" disabled={me.cash < (o.cost ?? 0)} label={t('market.accept')} onYes={() => g.act({ t: 'acceptJob', offerId: o.id })} />
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}
