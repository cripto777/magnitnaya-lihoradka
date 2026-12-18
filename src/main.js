// ============================================================================
//  ТОЧКА ВХОДА.
//  Инициализирует Telegram WebApp (если открыто внутри Telegram) и запускает
//  игру. В обычном браузере всё работает точно так же, просто без haptics.
// ============================================================================

import { Game } from './game.js?v=30';
import { startSession, SAVE_KEY, getWallet } from './net.js?v=30';

const tg = window.Telegram && window.Telegram.WebApp;

if (tg) {
  try {
    tg.ready();
    tg.expand();
    if (tg.disableVerticalSwipes) tg.disableVerticalSwipes();
    if (tg.setHeaderColor) tg.setHeaderColor('#08141b');
    if (tg.setBackgroundColor) tg.setBackgroundColor('#08141b');
  } catch (e) {
    /* старые клиенты Telegram */
  }
}

// iOS: без этого двойной тап зумит страницу и ломает прицеливание.
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });

// Метка сборки: дата, время и коммит, из которого собраны файлы.
// Если после пересборки метка старая, хостинг отдаёт прошлые файлы.
fetch('/build.json', { cache: 'no-store' })
  .then((response) => (response.ok ? response.json() : null))
  .then((info) => {
    const stamp = document.getElementById('build-stamp');
    if (!stamp || !info) return;
    const when = info.date
      ? new Date(info.date).toLocaleString('ru-RU', {
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '';
    stamp.textContent = `Сборка v${info.version || '?'} · ${when}`;
  })
  .catch(() => {
    /* метка не критична для игры */
  });

const canvas = document.getElementById('game');

if (!window.Matter) {
  document.body.innerHTML =
    '<div style="display:grid;place-items:center;height:100%;padding:24px;text-align:center;color:#f5ecdc;font:16px/1.5 system-ui,sans-serif">' +
    '<div><b>Не загрузился физический движок.</b><br>Проверьте, что файл <code>vendor/matter.min.js</code> лежит рядом с игрой.</div></div>';
} else {
  // В Telegram сначала берём сохранение с сервера (прогресс один на всех
  // устройствах), затем запускаем игру. Без Telegram — сразу запускаем.
  const boot = () => {
    const game = new Game(canvas);
    window.magnetFever = game;
    game.applyWallet(getWallet());
  };
  startSession()
    .then((serverSave) => {
      if (serverSave) {
        try {
          localStorage.setItem(SAVE_KEY, JSON.stringify(serverSave));
        } catch (e) {
          /* нет места — играем с тем, что есть */
        }
      }
      boot();
    })
    .catch(boot);
}
