// ============================================================================
//  ТОЧКА ВХОДА.
//  Инициализирует Telegram WebApp (если открыто внутри Telegram) и запускает
//  игру. В обычном браузере всё работает точно так же, просто без haptics.
// ============================================================================

import { Game } from './game.js?v=16';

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

const canvas = document.getElementById('game');

if (!window.Matter) {
  document.body.innerHTML =
    '<div style="display:grid;place-items:center;height:100%;padding:24px;text-align:center;color:#f5ecdc;font:16px/1.5 system-ui,sans-serif">' +
    '<div><b>Не загрузился физический движок.</b><br>Проверьте, что файл <code>vendor/matter.min.js</code> лежит рядом с игрой.</div></div>';
} else {
  window.magnetFever = new Game(canvas);
}
