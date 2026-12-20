import { useEffect } from 'react';
import { useGame } from './store';
import { Home } from './screens/Home';
import { Lobby } from './screens/Lobby';
import { Setup } from './screens/Setup';
import { Game } from './screens/Game';
import { Final } from './screens/Final';

export function App() {
  const g = useGame();
  const { t } = g.tr;
  useEffect(() => { document.documentElement.lang = g.lang === 'ky' ? 'ky' : 'ru'; document.title = g.lang === 'ky' ? 'Ырыс — жашоо, акча, тандоо' : 'Ырыс — жизнь, деньги, выбор'; }, [g.lang]);
  const v = g.view;
  let screen;
  if (!v) screen = g.session ? <div className="center"><div className="spin" /><p>{g.status === 'open' || g.session.mode === 'local' ? t('common.loading') : t('common.reconnecting')}</p><button className="btn ghost small" onClick={g.leave}>{t('common.back')}</button></div> : <Home g={g} />;
  else if (v.phase === 'lobby') screen = <Lobby g={g} />;
  else if (v.phase === 'setup') screen = <Setup g={g} />;
  else if (v.phase === 'year' && v.me) screen = <Game g={g} />;
  else if (v.phase === 'finished' && v.final) screen = <Final g={g} />;
  else screen = <div className="center"><p>{t('err.notInGame')}</p><button className="btn" onClick={g.leave}>{t('common.back')}</button></div>;
  return (
    <>
      {screen}
      {g.error && <div className="toast card" role="alert">{t(g.error)}</div>}
    </>
  );
}
