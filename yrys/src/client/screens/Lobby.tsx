import { useState } from 'react';
import type { GameApi } from '../store';
import { Avatar, Card, Seg, Tunduk } from '../ui';

export function Lobby({ g }: { g: GameApi }) {
  const v = g.view!;
  const { t } = g.tr;
  const isHost = v.hostId === v.you;
  const [copied, setCopied] = useState(false);
  const link = `${location.origin}${location.pathname}#join-${v.code}`;
  const local = g.session?.mode === 'local';
  const copy = async () => { try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* clipboard blocked: user copies manually */ } };
  return (
    <div className="shell" style={{ gridTemplateRows: 'auto 1fr' }}>
      <div className="topbar"><div className="l1"><span className="yr row" style={{ flex: 'none' }}><Tunduk size={22} color="#f2b100" /> {t('lobby.title')} {local ? '' : v.code}</span><button className="langbtn" onClick={g.leave}>{t('lobby.leave')}</button></div></div>
      <div className="main" style={{ paddingBottom: 30 }}>
        {!local && (
          <Card title={t('lobby.invite')}>
            <div style={{ fontFamily: 'Unbounded, sans-serif', fontSize: 40, letterSpacing: '0.12em', textAlign: 'center', color: 'var(--red)' }}>{v.code}</div>
            <input readOnly value={link} aria-label="link" onFocus={e => e.currentTarget.select()} />
            <button className="btn teal block" style={{ marginTop: 8 }} onClick={copy}>{copied ? t('lobby.copied') : t('lobby.copy')}</button>
          </Card>
        )}
        <Card title={`${t('lobby.players')} · ${v.players.length}/${v.config.maxPlayers}`}>
          <div className="list">
            {v.players.map(p => (
              <div className="item" key={p.id}>
                <div className="row" style={{ flexWrap: 'nowrap' }}><Avatar name={p.name} slot={v.players.indexOf(p)} small /><span>{p.name} {p.id === v.hostId && <span className="pill">{t('lobby.host')}</span>} {p.isBot && <span className="pill">{t('people.isBot')}</span>} {p.id === v.you && <span className="pill teal">{t('common.you')}</span>}</span></div>
                {isHost && p.id !== v.you && <button className="btn ghost small" onClick={() => g.lobby({ type: 'lobby', op: 'remove', playerId: p.id })}>{t('lobby.remove')}</button>}
              </div>
            ))}
          </div>
          {isHost && <button className="btn ghost block" style={{ marginTop: 8 }} disabled={v.players.length >= 8} onClick={() => g.lobby({ type: 'lobby', op: 'addBot' })}>+ {t('lobby.addBot')}</button>}
        </Card>
        {isHost ? (
          <Card>
            <div className="stack">
              <label>{t('lobby.years')}<Seg options={[10, 15, 20].map(n => ({ v: n, l: String(n) }))} value={v.config.years} onChange={n => g.lobby({ type: 'lobby', op: 'config', config: { years: n } })} /></label>
              {!local && <label>{t('lobby.timer')}<Seg options={[0, 180, 300, 600].map(n => ({ v: n, l: n ? `${n / 60} ${t('lobby.minutes')}` : t('lobby.noTimer') }))} value={v.config.timerSec} onChange={n => g.lobby({ type: 'lobby', op: 'config', config: { timerSec: n } })} /></label>}
              {(() => { const n = Math.min(v.config.fillBots ?? 0, 8 - v.players.length); return n > 0 ? <p className="muted" style={{ margin: 0 }}>{t('lobby.autoBots', { n })}</p> : null; })()}
              <button className="btn gold block" disabled={v.players.length < 1} onClick={() => g.lobby({ type: 'lobby', op: 'start' })}>{t('lobby.start')}</button>
            </div>
          </Card>
        ) : <p className="muted" style={{ textAlign: 'center' }}>{t('lobby.wait')}</p>}
      </div>
    </div>
  );
}
