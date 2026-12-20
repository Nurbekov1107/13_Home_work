import { BUSINESS_BY_ID, CARS, GOAL_BY_ID, OPP_BY_ID, PILLARS, PROFESSION_BY_ID } from '../../engine/index';
import type { GameApi } from '../store';
import { LineChart } from '../Chart';
import { Avatar, Card, KV, Meter } from '../ui';
import { pct, playerName, playerSlot } from '../util';

/** Human label for a decision/report key such as "sell:biz:cafe" or "winnersCurse:land_auction". */
function useLabel(g: GameApi) {
  const { t, tt, has } = g.tr;
  return (key: string): string => {
    const [a, b, c] = key.split(':');
    const tpl = (id: string) => (OPP_BY_ID[id] ? tt(OPP_BY_ID[id].title) : id);
    if (a === 'winnersCurse') return `${t('mist.winnersCurse')}: ${tpl(b)}`;
    if (a === 'auction') return `${t('best.auction')}: ${tpl(b)}`;
    if (a === 'invest' && b !== 'pyramid') return `${t('best.invest')}: ${t('asset.' + b)}`;
    if (a === 'invest') return t('wi.pyramid');
    if (a === 'sell' && b === 'biz') return `${t('best.sell:biz')}: ${BUSINESS_BY_ID[c] ? tt(BUSINESS_BY_ID[c].name) : c}`;
    if (a === 'buy' && b === 'car') return `${t('wi.car')}: ${CARS.find(x => x.id === c)?.name ?? ''}`;
    if (a === 'consume') return t('mist.consume');
    if (a === 'event') return has('wi.' + b) ? t('wi.' + b) : t('wi.event');
    if (has('mist.' + key)) return t('mist.' + key);
    if (has('best.' + key)) return t('best.' + key);
    if (a === 'loss') return t('mist.loss');
    return key;
  };
}
const yr = (y: number) => (y > 0 ? `${2026 + y}: ` : '');

export function Final({ g }: { g: GameApi }) {
  const label = useLabel(g);
  const v = g.view!;
  const { t, tt, money } = g.tr;
  const fin = v.final!;
  const results = [...fin.results].sort((a, b) => a.rank - b.rank);
  const mine = results.find(r => r.playerId === v.you);
  const rep = fin.report;
  const reveal = v.reveal ?? [];
  const goalOf = (id: string) => reveal.find(r => r.id === id)?.goal;
  const series = reveal.map(r => ({ id: r.id, name: playerName(v, r.id), slot: playerSlot(v, r.id), highlight: r.id === v.you, points: r.history.map(h => ({ x: 2026 + h.year, y: h.netWorthReal })) })).filter(s => s.points.length > 0);
  const myGoal = mine ? GOAL_BY_ID[goalOf(mine.playerId) ?? ''] : undefined;
  return (
    <div style={{ minHeight: '100%' }}>
      <header className="final-hero">
        <div style={{ maxWidth: 760, margin: '0 auto' }}>
          <h1>{t('final.title')}</h1>
          {mine && <p style={{ fontSize: 18 }}>{t('final.rank')}: <b>{mine.rank}</b> · {t('final.total')}: <b>{Math.round(mine.total)}</b>{myGoal ? ` · ${t('final.goal')}: ${tt(myGoal.name)}` : ''}</p>}
        </div>
      </header>
      <main className="wrap stack" style={{ maxWidth: 760 }}>
        <Card title={t('final.ranking')}>
          <div className="podium">
            {results.map(r => {
              const p = v.players.find(x => x.id === r.playerId);
              const goal = GOAL_BY_ID[goalOf(r.playerId) ?? ''];
              return (
                <div key={r.playerId} className={'rank' + (r.rank === 1 ? ' first' : '')}>
                  <span className="place">{r.rank}</span>
                  <Avatar name={p?.name ?? '?'} slot={playerSlot(v, r.playerId)} small />
                  <div><b>{p?.name}</b>{r.playerId === v.you ? ` (${t('common.you')})` : ''}<div className="muted">{p?.profession ? tt(PROFESSION_BY_ID[p.profession]?.name) : ''}{goal ? ` · ${tt(goal.name)}` : ''}{r.handicap ? ` · ${r.handicap > 0 ? '+' : ''}${r.handicap} ${t('final.handicap')}` : ''}</div></div>
                  <b className="num" style={{ fontSize: 20 }}>{Math.round(r.total)}</b>
                </div>
              );
            })}
          </div>
        </Card>

        {series.length > 0 && <Card title={t('final.nwChart')}><LineChart series={series} tr={g.tr} label={t('final.nwChart')} /></Card>}

        {mine && (
          <Card title={t('final.pillars')}>
            <div className="pillars">
              {PILLARS.map(k => <Meter key={k} label={`${t('pillar.' + k)}${mine.weights[k] > 1 ? ' ×' + mine.weights[k] : ''}`} value={mine.pillars[k]} color={mine.weights[k] > 1 ? 'gold' : undefined} />)}
            </div>
            {myGoal && (
              <>
                <h3 style={{ marginTop: 12 }}>{t('final.ach')}</h3>
                <ul style={{ margin: 0, paddingLeft: 18 }}>{mine.achievements.map(a => { const def = myGoal.achievements.find(x => x.id === a.id); return <li key={a.id} className={a.done ? 'good' : 'muted'}>{a.done ? '✓' : '○'} {def ? tt(def.name) : a.id}{a.done ? ' +25' : ''}</li>; })}</ul>
              </>
            )}
            <p className="muted" style={{ marginTop: 8 }}>{t('final.scoreHint')}</p>
          </Card>
        )}

        {rep && (
          <Card title={t('final.report')}>
            <p className="muted">{t('final.disclaimer')}</p>
            <div className="row" style={{ gap: 6, margin: '6px 0 10px' }}><span className="pill gold">{t('final.style')}: {t('style.' + rep.style)}</span></div>
            <KV k={t('final.savings')} v={pct(rep.savingsRate)} cls={rep.savingsRate >= 0.1 ? 'good' : 'bad'} />
            <KV k={t('final.interest')} v={money(rep.interestPaid)} />
            <KV k={t('final.status')} v={money(rep.statusSpent)} />
            {rep.scamLost > 0 && <KV k={t('final.scam')} v={money(rep.scamLost)} cls="bad" />}
            <KV k={t('final.deals')} v={rep.dealsDone} />

            {rep.insights.length > 0 && <><h3 style={{ marginTop: 14 }}>{t('final.insights')}</h3><ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6 }}>{rep.insights.map(k => <li key={k}>{t('ins.' + k)}</li>)}</ul></>}

            {rep.investments.length > 0 && (
              <><h3 style={{ marginTop: 14 }}>{t('final.invest')}</h3>
                <div className="hscroll"><table className="tbl"><thead><tr><th />{['final.cost', 'money.value', 'final.roi', 'final.depAlt'].map(k => <th key={k}>{t(k)}</th>)}</tr></thead>
                  <tbody>{rep.investments.map((x, i) => <tr key={i}><th>{t('asset.' + x.kind)}</th><td className="num">{money(x.cost)}</td><td className="num">{money(x.value)}</td><td className={'num ' + (x.roi >= 0 ? 'good' : 'bad')}>{pct(x.roi)}</td><td className="num">{money(x.depositAlt)}</td></tr>)}</tbody></table></div></>
            )}

            {rep.mistakes.length > 0 && <><h3 style={{ marginTop: 14 }}>{t('final.mistakes')}</h3>{rep.mistakes.map((m, i) => <KV key={i} k={yr(m.year) + label(m.key)} v={money(m.amount)} cls="bad" />)}</>}
            {rep.best.length > 0 && <><h3 style={{ marginTop: 14 }}>{t('final.best')}</h3>{rep.best.map((m, i) => <KV key={i} k={yr(m.year) + label(m.key)} v={money(m.amount)} cls="good" />)}</>}
            {rep.whatIf.length > 0 && <><h3 style={{ marginTop: 14 }}>{t('final.whatIf')}</h3><ul style={{ margin: 0, paddingLeft: 18 }}>{rep.whatIf.map((w, i) => <li key={i}>{t('final.whatIfLine', { v: w.amount, y: 2026 + w.year, alt: w.alt ?? 0 })}{w.key ? ` (${label(w.key)})` : ''}</li>)}</ul></>}
            {rep.missed.length > 0 && <><h3 style={{ marginTop: 14 }}>{t('final.missed')}</h3><ul style={{ margin: 0, paddingLeft: 18 }}>{rep.missed.map((m, i) => <li key={i}>{t('final.missedLine', { tpl: m.tpl, y: 2026 + m.year, p: m.price, v: m.trueValue })}</li>)}</ul></>}

            {rep.benchmarks.length > 0 && mine && (
              <><h3 style={{ marginTop: 14 }}>{t('final.benchmark')}</h3>
                <KV k={<b>{t('common.you')}</b>} v={`${Math.round(mine.total - mine.handicap)} · ${money(reveal.find(r => r.id === v.you)?.history.slice(-1)[0]?.netWorthReal ?? 0)}`} />
                {rep.benchmarks.map(b => <KV key={b.strategy} k={t('bench.' + b.strategy)} v={`${Math.round(b.total)} · ${money(b.nwReal)}`} />)}
                <p className="muted">{t('final.benchHint')}</p></>
            )}
          </Card>
        )}
        <button className="btn gold block" onClick={g.leave}>{t('final.newGame')}</button>
      </main>
    </div>
  );
}
