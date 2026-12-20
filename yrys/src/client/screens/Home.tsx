import { useEffect, useState } from 'react';
import type { GameApi } from '../store';
import { SOLO_ONLY } from '../store';
import { Card, Tunduk } from '../ui';

function HeroArt() {
  return (
    <svg className="hero-art" viewBox="0 0 400 260" role="img" aria-label="Ала-Тоо, боз үй и солнце">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#c21f3a" /><stop offset="1" stopColor="#e8533f" /></linearGradient>
        <linearGradient id="lake" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1aa39b" /><stop offset="1" stopColor="#0b6f6a" /></linearGradient>
      </defs>
      <rect width="400" height="260" rx="22" fill="url(#sky)" />
      <circle cx="292" cy="78" r="38" fill="#f2b100" />
      {Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * Math.PI * 2; return <line key={i} x1={292 + Math.cos(a) * 46} y1={78 + Math.sin(a) * 46} x2={292 + Math.cos(a) * 58} y2={78 + Math.sin(a) * 58} stroke="#f2b100" strokeWidth="4" strokeLinecap="round" />; })}
      <path d="M0 170 L60 96 L96 132 L150 62 L206 140 L250 100 L318 158 L360 118 L400 150 V260 H0Z" fill="#f6d7cf" opacity=".55" />
      <path d="M150 62 L172 92 L160 88 L150 100 L140 88 L130 92Z M60 96 L74 113 L60 110 L50 114Z" fill="#fff" opacity=".9" />
      <path d="M0 196 L70 140 L120 176 L190 118 L260 178 L320 146 L400 190 V260 H0Z" fill="#7c0f22" />
      <path d="M0 214 C80 200 160 222 240 210 C300 200 350 206 400 212 V260 H0Z" fill="url(#lake)" />
      <path d="M30 226 h60 M140 236 h40 M250 228 h70" stroke="#bff2ec" strokeWidth="3" strokeLinecap="round" opacity=".7" />
      <g transform="translate(70 168)">
        <ellipse cx="40" cy="44" rx="48" ry="6" fill="#3d0a14" opacity=".35" />
        <path d="M2 42 V26 C2 18 78 18 78 26 V42Z" fill="#fff6ea" />
        <path d="M2 26 C10 4 70 4 78 26 C60 20 20 20 2 26Z" fill="#f4e6d5" />
        <path d="M14 23 C26 10 54 10 66 23" fill="none" stroke="#a3162d" strokeWidth="3" />
        <path d="M2 34 H78" stroke="#a3162d" strokeWidth="3" />
        <path d="M6 34 l6 -5 6 5 6 -5 6 5 6 -5 6 5 6 -5 6 5 6 -5 6 5 6 -5" fill="none" stroke="#f2b100" strokeWidth="2" />
        <rect x="32" y="28" width="16" height="14" rx="2" fill="#a3162d" />
        <circle cx="40" cy="9" r="4" fill="#f2b100" />
      </g>
    </svg>
  );
}

export function Home({ g }: { g: GameApi }) {
  const { tr } = g;
  const { t } = tr;
  const [code, setCode] = useState('');
  useEffect(() => {
    const m = /join-([A-Za-z0-9]{4,6})/.exec(location.hash);
    if (m) setCode(m[1].toUpperCase());
  }, []);
  const canOnline = !SOLO_ONLY && g.online !== false;
  return (
    <>
      <header className="hero">
        <div className="hero-in">
          <div>
            <div className="brand">
              <span className="logo"><Tunduk size={30} color="#f2b100" /></span>
              <button className="langbtn" onClick={() => g.setLang(g.lang === 'ru' ? 'ky' : 'ru')}>{t('common.lang')}</button>
            </div>
            <h1>Ырыс</h1>
            <div className="tag">{t('app.tagline')}</div>
            <p>{t('app.sub')}</p>
          </div>
          <HeroArt />
        </div>
      </header>
      <main className="wrap">
        <div className="home-grid">
          <div className="stack">
            <Card>
              <div className="stack">
                <label htmlFor="name">{t('home.name')}
                  <input id="name" maxLength={24} value={g.name} onChange={e => g.setName(e.target.value)} autoComplete="nickname" />
                </label>
                {canOnline && <>
                  <h3 style={{ margin: '4px 0 0' }}>{t('home.online')}</h3>
                  <button className="btn block" disabled={!g.online} onClick={() => g.create('online')}>{t('home.create')}</button>
                  <div className="row">
                    <input id="code" aria-label={t('home.code')} placeholder={t('home.code')} value={code} maxLength={6} style={{ textTransform: 'uppercase', flex: '1 1 120px' }} onChange={e => setCode(e.target.value.toUpperCase())} />
                    <button className="btn teal" style={{ flex: '0 0 auto' }} disabled={!g.online || code.length < 4} onClick={() => g.join(code)}>{t('home.join')}</button>
                  </div>
                </>}
                {!SOLO_ONLY && g.online === false && <p className="muted">{t('home.offline')}</p>}
                {SOLO_ONLY && <p className="muted">{t('home.soloOnly')}</p>}
                <button className="btn gold block" onClick={() => g.create('local', { fillBots: 3, maxPlayers: 4 })}>{t('home.solo')}</button>
              </div>
            </Card>
            <Card title={t('home.history')}>
              {g.history.length === 0 ? <p className="muted">{t('home.noHistory')}</p> : (
                <div className="list">
                  {g.history.slice(0, 12).map(h => {
                    const me = h.players.find(p => p.you);
                    return (
                      <div className="item" key={h.code + h.token}>
                        <div>
                          <b>{h.players.map(p => p.name).join(', ')}</b>
                          <div className="muted">{new Date(h.updatedAt).toLocaleDateString(g.lang === 'ky' ? 'ky-KG' : 'ru-RU')} · {h.phase === 'finished' ? `${t('final.rank')}: ${me?.rank ?? '—'} · ${me?.total ?? ''}` : h.phase === 'year' ? t('top.year', { y: h.year, n: h.years }) : h.code}</div>
                        </div>
                        <button className="btn small ghost" onClick={() => g.resume(h)}>{h.phase === 'finished' ? t('home.result') : t('home.continue')}</button>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>
          <Card title={t('home.howto')} className="howto">
            <ol>{[1, 2, 3, 4].map(i => <li key={i}>{t('howto.' + i)}</li>)}</ol>
            <p className="muted" style={{ marginTop: 12 }}>{t('howto.5')}</p>
          </Card>
        </div>
      </main>
    </>
  );
}
