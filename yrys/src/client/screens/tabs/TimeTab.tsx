import { BUSINESS_BY_ID, OPP_BY_ID } from '../../../engine/index';
import type { EnergyPlan, SkillKey } from '../../../engine/index';
import type { GameApi } from '../../store';
import { Card, Meter, Stepper } from '../../ui';
import { myBusinesses } from '../../util';

const SKILLS: SkillKey[] = ['prof', 'biz', 'fin', 'lang'];

export function TimeTab({ g }: { g: GameApi }) {
  const v = g.view!;
  const me = v.me!;
  const { t, tt, money } = g.tr;
  const cap = me.derived.energyCap;
  const used = me.derived.energyUsed;
  const plan = me.plan;
  const send = (patch: Partial<EnergyPlan>) => g.act({ t: 'plan', plan: { ...plan, ...patch } });
  const maxFor = (cur: number) => Math.max(0, Math.min(6, cur + cap + 2 - used));
  const jobE = me.job ? (me.job.partTime ? Math.ceil(me.job.energy / 2) : me.job.energy) : 0;
  const biz = myBusinesses(v);
  const recurringE = me.recurring.filter(r => r.energy > 0);
  const free = cap - used;
  const row = (label: string, value: number, onChange: (n: number) => void, hint?: string) => (
    <div className="energy"><div><b>{label}</b>{hint && <div className="muted">{hint}</div>}</div><Stepper label={label} value={value} max={maxFor(value)} onChange={onChange} /></div>
  );
  return (
    <>
      <Card title={t('time.title')} right={<b className={'num ' + (used > cap ? 'bad' : '')}>{t('time.used', { u: used, c: cap })}</b>}>
        <div className="pips" aria-hidden="true">{Array.from({ length: Math.max(cap, used) }, (_, i) => <i key={i} className={i < used ? (i >= cap ? 'over' : 'on') : ''} />)}</div>
        {used > cap && <p className="bad">{t('time.over')}</p>}
        {me.job && <div className="energy"><div><b>{t('time.job')}</b><div className="muted">{t('market.level', { n: me.job.level })}</div></div><b className="num" style={{ paddingRight: 16 }}>{jobE}</b></div>}
        {me.job && row(t('time.overtime'), plan.overtime, n => send({ overtime: n }), t('time.overtimeHint'))}
        {biz.map(b => row(`${t('time.business')}: ${tt(BUSINESS_BY_ID[b.type].name)}`, plan.business[b.id] ?? 0, n => send({ business: { ...plan.business, [b.id]: n } }), b.hiredManager ? t('biz.hired') : t('time.bizHint', { n: BUSINESS_BY_ID[b.type].energy })))}
        {row(t('time.family'), plan.family, n => send({ family: n }), t('time.familyHint'))}
        {row(t('time.health'), plan.health, n => send({ health: n }), t('time.healthHint'))}
        {row(t('time.network'), plan.network, n => send({ network: n }), t('time.networkHint', { v: money(25000 * v.macro.cpi) }))}
        {recurringE.map(r => <div key={r.id} className="energy"><div><b>{OPP_BY_ID[r.label] ? tt(OPP_BY_ID[r.label].title) : t('rec.' + r.label)}</b><div className="muted">{t('time.fixed')}</div></div><b className="num" style={{ paddingRight: 16 }}>{r.energy}</b></div>)}
        <div className="energy"><b>{t('time.free')}</b><b className={'num ' + (free < 0 ? 'bad' : 'good')} style={{ paddingRight: 16 }}>{free}</b></div>
      </Card>

      <Card title={t('time.study')}>
        {SKILLS.map(s => row(`${t('skill.' + s)} · ${me.skills[s]}`, plan.study[s] ?? 0, n => send({ study: { ...plan.study, [s]: n } }), t('time.xp', { a: me.xp[s], b: 2 * (me.skills[s] + 1) })))}
        <label className="row" style={{ marginTop: 8, flexWrap: 'nowrap' }}>
          <input type="checkbox" style={{ width: 22, height: 22, flex: 'none' }} checked={plan.paidStudy} onChange={e => send({ paidStudy: e.target.checked })} />
          <span>{t('time.paidStudy')}</span>
        </label>
        <p className="muted" style={{ marginTop: 6 }}>{t('time.skillHint')}</p>
      </Card>

      <Card title={t('time.stats')}>
        <div className="stack" style={{ gap: 8 }}>
          <Meter label={t('stat.health')} value={me.health} />
          <Meter label={t('stat.stress')} value={me.stress} color="red" />
          <Meter label={t('stat.family')} value={me.family} />
          <Meter label={t('stat.reputation')} value={me.reputation} color="gold" />
          <Meter label={t('stat.happiness')} value={me.happiness} color="gold" />
        </div>
      </Card>
    </>
  );
}
