import { useState } from 'react';
import { GOAL_BY_ID, LIFESTYLES, LOCATIONS, PROFESSION_BY_ID } from '../../engine/index';
import { START_HANDICAP } from '../../engine/data/professions';
import type { GameApi } from '../store';
import { Avatar, Card } from '../ui';

export function Setup({ g }: { g: GameApi }) {
  const v = g.view!;
  const me = v.me!;
  const { t, tt, money } = g.tr;
  const [prof, setProf] = useState<string | null>(null);
  const [goal, setGoal] = useState<string | null>(null);
  if (me.setupDone) {
    return <div className="center"><div className="spin" /><p>{t('setup.waiting')}</p><div className="row" style={{ justifyContent: 'center' }}>{v.players.map(p => <span key={p.id} className={'pill ' + (p.setupDone ? 'teal' : '')}>{p.name}</span>)}</div></div>;
  }
  return (
    <div className="wrap stack" style={{ maxWidth: 760 }}>
      <h2 style={{ fontSize: 26 }}>{t('setup.title')}</h2>
      <div className="chars">
        {me.professionOptions.map((id, i) => {
          const pr = PROFESSION_BY_ID[id];
          const pv = me.setupPreview?.find(x => x.id === id);
          const hc = START_HANDICAP[id] ?? 0;
          return (
            <button key={id} className="char" aria-pressed={prof === id} onClick={() => setProf(id)}>
              <div className="head"><Avatar name={pr.hero} slot={i + 2} /><div><b style={{ fontSize: 18 }}>{pr.hero} · {tt(pr.name)}</b><div className="muted">{tt(LOCATIONS[pr.location].name)} · {t('housing.' + pr.housing)} · {tt(LIFESTYLES[pr.lifestyle ?? 2]?.name)}</div></div></div>
              <span>{tt(pr.desc)}</span>
              <div className="row" style={{ gap: 6 }}>
                {pv && <span className="pill">{t('setup.salary')}: {money(pv.income)}</span>}
                {pv && <span className={'pill ' + (pv.net < 0 ? 'bad' : '')}>{t('setup.left')}: {money(pv.net)}</span>}
                <span className="pill">{t('setup.cash')}: {money(pr.cash)}</span>
                {pv && pv.debt > 0 && <span className="pill">{t('setup.debt')}: {money(pv.debt)}</span>}
                {hc !== 0 && <span className={'pill ' + (hc > 0 ? 'gold' : '')}>{t('setup.handicap')}: {hc > 0 ? '+' : ''}{hc}</span>}
              </div>
              <small className="good">+ {tt(pr.pros)}</small>
              <small className="bad">− {tt(pr.cons)}</small>
            </button>
          );
        })}
      </div>
      <Card title={t('setup.goal')}>
        <p className="muted">{t('setup.goalHint')}</p>
        <div className="chars">
          {me.goalOptions.map(id => {
            const gl = GOAL_BY_ID[id];
            return (
              <button key={id} className="char" aria-pressed={goal === id} onClick={() => setGoal(id)}>
                <b>{tt(gl.name)}</b>
                <span className="muted">{tt(gl.desc)}</span>
                <div className="row" style={{ gap: 6 }}>{Object.keys(gl.weights).map(k => <span key={k} className="pill gold">{t('pillar.' + k)} ×2</span>)}</div>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14 }}>{gl.achievements.map(a => <li key={a.id}>{tt(a.name)}</li>)}</ul>
              </button>
            );
          })}
        </div>
      </Card>
      <button className="btn gold block" disabled={!prof || !goal} onClick={() => g.act({ t: 'setup', profession: prof!, goal: goal as never })}>{t('setup.confirm')}</button>
    </div>
  );
}
