import { EVENT_BY_ID, LIFESTYLES, NEWS_BY_ID } from '../../../engine/index';
import type { YearResult } from '../../../engine/index';
import type { GameApi } from '../../store';
import { Card, KV, Seg } from '../../ui';
import { pct } from '../../util';

const INC = ['salary', 'spouse', 'business', 'rent', 'interest', 'side', 'p2pIn'] as const;
const EXP = ['living', 'housing', 'kids', 'loans', 'car', 'study', 'network', 'abroad', 'insurance', 'p2pOut', 'otherExp'] as const;

export function YearResultBody({ g, r }: { g: GameApi; r: YearResult }) {
  const { t, money } = g.tr;
  const b = r.breakdown;
  return (
    <div className="stack">
      <div className="kv" style={{ fontSize: 17 }}><span>{t('res.nw', { a: money(r.netWorthBefore), b: '' }).replace(/\s*$/, '')}</span><b className={r.netWorthAfter >= r.netWorthBefore ? 'good' : 'bad'}>{money(r.netWorthAfter)}</b></div>
      <div className="grid2">
        <div><h3>{t('year.income')}</h3>{INC.filter(k => Math.round(b[k]) !== 0).map(k => <KV key={k} k={t('b.' + k)} v={money(b[k])} />)}<KV k={t('common.total')} v={money(b.income)} cls="good" /></div>
        <div><h3>{t('year.expenses')}</h3>{EXP.filter(k => Math.round(b[k]) !== 0).map(k => <KV key={k} k={t('b.' + k)} v={money(b[k])} />)}<KV k={t('common.total')} v={money(b.expenses)} cls="bad" /></div>
      </div>
      <KV k={t('year.net')} v={money(b.net)} cls={b.net >= 0 ? 'good' : 'bad'} />
      {Object.keys(r.deltas).length > 0 && (
        <div className="row" style={{ gap: 6 }}>
          {Object.entries(r.deltas).filter(([, d]) => Math.round(d ?? 0) !== 0).map(([k, d]) => <span key={k} className="pill">{t('stat.' + k)} <b className={(k === 'stress' ? -(d ?? 0) : (d ?? 0)) >= 0 ? 'good' : 'bad'}>{(d ?? 0) > 0 ? '+' : ''}{Math.round(d ?? 0)}</b></span>)}
        </div>
      )}
      {r.log.length > 0 && <div><h3>{t('res.log')}</h3><ul style={{ margin: 0, paddingLeft: 18 }}>{r.log.map((l, i) => <li key={i} className={l.tone === 'good' ? 'good' : l.tone === 'bad' ? 'bad' : ''}>{t(l.key, l.params)}</li>)}</ul></div>}
    </div>
  );
}

export function YearTab({ g, onResult }: { g: GameApi; onResult: () => void }) {
  const v = g.view!;
  const me = v.me!;
  const { t, tt, money } = g.tr;
  const m = v.macro;
  const fc = me.derived.forecast;
  const recentLog = me.log.filter(l => l.year === v.year).slice(-8);
  return (
    <>
      <Card title={t('year.events')} right={me.pending.length ? <span className="pill gold">{me.pending.length}</span> : undefined}>
        {me.pending.length === 0 && <p className="muted">{t('year.noEvents')}</p>}
        <div className="stack">
          {me.pending.map(pe => {
            const def = EVENT_BY_ID[pe.eventId];
            if (!def) return null;
            return (
              <article key={pe.uid} className="card event" style={{ boxShadow: 'none' }}>
                <h3>{tt(def.title, pe.params)}</h3>
                <p>{tt(def.text, pe.params)}</p>
                <div className="opts">
                  {pe.options.map(o => {
                    const od = def.options.find(x => x.id === o.id)!;
                    return (
                      <button key={o.id} className="opt" disabled={!o.available} onClick={() => g.act({ t: 'event', uid: pe.uid, option: o.id })}>
                        <b>{tt(od.label, pe.params)}</b>
                        <div className="meta">
                          {o.cost > 0 && <span>{t('year.cost', { v: money(o.cost) })}</span>}
                          {od.hint && <span>{tt(od.hint, pe.params)}</span>}
                          {!o.available && <span className="bad">{t('year.unavailable')}</span>}
                        </div>
                        {o.showFin && od.fin && <div className="fin">💡 {t('year.finHint')}: {tt(od.fin.text, pe.params)}</div>}
                      </button>
                    );
                  })}
                </div>
              </article>
            );
          })}
        </div>
      </Card>

      {recentLog.length > 0 && (
        <Card title={t('year.log')}>
          <ul style={{ margin: 0, paddingLeft: 18 }}>{recentLog.map((l, i) => <li key={i} className={l.tone === 'good' ? 'good' : l.tone === 'bad' ? 'bad' : ''}>{t(l.key, l.params)}</li>)}</ul>
        </Card>
      )}

      {me.lastResult && (
        <Card title={t('year.summary')} right={<button className="btn ghost small" style={{ flex: 'none' }} onClick={onResult}>{t('year.details')}</button>}>
          <KV k={t('year.income')} v={money(me.lastResult.breakdown.income)} />
          <KV k={t('year.expenses')} v={money(me.lastResult.breakdown.expenses)} />
          <KV k={t('year.net')} v={money(me.lastResult.breakdown.net)} cls={me.lastResult.breakdown.net >= 0 ? 'good' : 'bad'} />
        </Card>
      )}

      <Card title={t('year.news')} right={<span className={'pill ' + (m.phase === 'crisis' ? 'red' : m.phase === 'boom' ? 'gold' : 'teal')}>{t('phase.' + m.phase)}</span>}>
        <div className="row" style={{ gap: 6, marginBottom: 8 }}>
          <span className="pill">{t('year.inflation', { r: pct(m.inflation, 1) })}</span>
          <span className="pill">{t('year.policy', { r: pct(m.policyRate, 1) })}</span>
          <span className="pill">{t('year.fx', { r: m.fx.toFixed(1).replace('.', ',') })}</span>
          <span className="pill">{t('money.cpi', { v: m.cpi.toFixed(2).replace('.', ',') })}</span>
        </div>
        {m.news.length === 0 && <p className="muted">{t('year.quiet')}</p>}
        {m.news.map(n => {
          const def = NEWS_BY_ID[n.id];
          if (!def) return null;
          return <div key={n.id} className="item" style={{ gridTemplateColumns: '1fr' }}><b className={def.tone === 'good' ? 'good' : def.tone === 'bad' ? 'bad' : ''}>{tt(def.title, n.params)}</b><span className="muted">{tt(def.text, n.params)}</span></div>;
        })}
      </Card>

      <Card title={t('year.forecast')}>
        {fc ? (
          <div className="stack" style={{ gap: 6 }}>
            <p className="muted">{t('year.nextPhase')}</p>
            {(['growth', 'boom', 'slowdown', 'crisis'] as const).map(ph => (
              <div key={ph} className="meter"><span>{t('phase.' + ph)}</span><div className={'bar ' + (ph === 'crisis' ? 'red' : ph === 'boom' ? 'gold' : '')}><i style={{ width: Math.round(fc[ph] * 100) + '%' }} /></div><b className="num" style={{ textAlign: 'right' }}>{Math.round(fc[ph] * 100)}%</b></div>
            ))}
          </div>
        ) : <p className="muted">{t('year.noForecast')}</p>}
      </Card>

      <Card title={t('year.lifestyle')}>
        <Seg options={[1, 2, 3, 4, 5].map(l => ({ v: l, l: tt(LIFESTYLES[l].name) }))} value={me.lifestyle} onChange={l => g.act({ t: 'lifestyle', level: l })} label={t('year.lifestyle')} />
        <p className="muted" style={{ marginTop: 6 }}>{tt(LIFESTYLES[me.lifestyle].desc)} · {t('b.living')}: {money(me.derived.budget.living / 12)} {t('common.perMonth')}</p>
        {me.lifestyle > me.lifestyleRef && <p className="muted">{t('year.hedonic')}</p>}
        {(me.married || me.dating) && (
          <label className="row" style={{ marginTop: 8, flexWrap: 'nowrap' }}>
            <input type="checkbox" style={{ width: 22, height: 22, flex: 'none' }} checked={me.wantsKids} onChange={e => g.act({ t: 'wantsKids', value: e.target.checked })} />
            <span>{t('year.kids')} {me.kids.length > 0 && `(${me.kids.length})`}</span>
          </label>
        )}
      </Card>
    </>
  );
}
