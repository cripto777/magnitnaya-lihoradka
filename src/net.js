// ============================================================================
//  СВЯЗЬ С СЕРВЕРОМ.
//  Когда игра открыта внутри Telegram, сервер узнаёт игрока по initData,
//  хранит его прогресс в /app/data и считает статистику.
//  В обычном браузере сеть молчит: прогресс остаётся в localStorage.
// ============================================================================

export const SAVE_KEY = 'magnet-fever-save-v2';

let initData = '';
let online = false;
let timer = null;
let pending = null;
let lastSentAt = 0;

// Как часто отправлять сохранение: не чаще одного раза в 5 секунд.
const SEND_EVERY = 5000;

/** Начать сессию: отправить initData и получить сохранение с сервера (или null). */
export async function startSession() {
  const tg = window.Telegram && window.Telegram.WebApp;
  initData = (tg && tg.initData) || '';
  if (!initData) return null;
  online = true;

  let localSave = null;
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) localSave = JSON.parse(raw);
  } catch (e) {
    /* битое сохранение — не беда */
  }

  const controller = new AbortController();
  const guard = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch('/api/session', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ initData, save: localSave }),
      signal: controller.signal,
    });
    if (!response.ok) return null;
    const data = await response.json();
    return data && data.ok ? data.save || null : null;
  } catch (e) {
    /* нет связи — играем на localStorage */
    return null;
  } finally {
    clearTimeout(guard);
  }
}

function sendNow(keepalive) {
  if (!pending || !online) return;
  const body = JSON.stringify({ initData, save: pending });
  pending = null;
  lastSentAt = Date.now();
  try {
    fetch('/api/save', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
      keepalive: !!keepalive,
    }).catch(() => {
      /* повторим при следующем сохранении */
    });
  } catch (e) {
    /* сеть недоступна */
  }
}

/** Запланировать отправку сохранения на сервер. */
export function scheduleSave(payload) {
  if (!online) return;
  pending = payload;
  if (timer) return;
  const wait = Math.max(500, SEND_EVERY - (Date.now() - lastSentAt));
  timer = setTimeout(() => {
    timer = null;
    sendNow(false);
  }, wait);
}

/** Отправить сохранение прямо сейчас: при сворачивании или закрытии игры. */
export function flushNow() {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  if (!pending || !online) return;
  const body = JSON.stringify({ initData, save: pending });
  pending = null;
  lastSentAt = Date.now();
  try {
    if (navigator.sendBeacon && navigator.sendBeacon('/api/save', new Blob([body], { type: 'application/json' }))) return;
  } catch (e) {
    /* sendBeacon недоступен */
  }
  try {
    fetch('/api/save', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => {});
  } catch (e) {
    /* сеть недоступна */
  }
}

/** «Начать сначала»: стереть сохранение и на сервере. */
export function resetServerSave() {
  if (!online) return;
  pending = null;
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  try {
    fetch('/api/save', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ initData, reset: true }),
      keepalive: true,
    }).catch(() => {});
  } catch (e) {
    /* сеть недоступна */
  }
}

// Если игрок свернул Telegram или закрыл вкладку — сохранение уже уходит.
window.addEventListener('pagehide', flushNow);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushNow();
});
