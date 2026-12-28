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

// Кошелёк Telegram-игрока: алмазы, купленные товары и заряды.
let wallet = { gems: 0, owned: [], locations: [], charges: {}, god: false };

function setLocalWallet(next) {
  if (!next || typeof next !== 'object') return wallet;
  wallet = {
    gems: Math.max(0, Number(next.gems) || 0),
    owned: Array.isArray(next.owned) ? next.owned : [],
    locations: Array.isArray(next.locations) ? next.locations : [],
    charges: next.charges && typeof next.charges === 'object' ? next.charges : {},
    god: !!next.god,
  };
  return wallet;
}

/** Текущий кошелёк (для магазина и режима «бог»). */
export function getWallet() {
  return wallet;
}

/** В обычном браузере (без Telegram) платные покупки недоступны. */
export function isOnline() {
  return online;
}

/** Никнейм игрока для рейтинга: имя из Telegram, иначе «Игрок». */
export function getPlayerName() {
  try {
    const tg = window.Telegram && window.Telegram.WebApp;
    const user = tg && tg.initDataUnsafe && tg.initDataUnsafe.user;
    if (user) return String(user.first_name || user.username || 'Игрок').trim() || 'Игрок';
  } catch (e) {
    /* браузер без Telegram */
  }
  return 'Игрок';
}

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
    if (data && data.wallet) setLocalWallet(data.wallet);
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

// --- Алмазы и Telegram Stars -----------------------------------------------

async function postJson(path, body) {
  if (!online) throw new Error('offline');
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ initData, ...body }),
  });
  const data = await response.json().catch(() => null);
  if (data && data.wallet) setLocalWallet(data.wallet);
  if (!response.ok || !data || !data.ok) {
    const error = new Error((data && data.error) || 'failed');
    error.data = data;
    throw error;
  }
  return data;
}

/** Свежий кошелёк с сервера. */
export async function fetchWallet() {
  if (!online) return wallet;
  try {
    const data = await postJson('/api/wallet', {});
    return data.wallet || wallet;
  } catch (e) {
    return wallet;
  }
}

/** Создать счёт на пакет алмазов и открыть окно оплаты Telegram. */
export async function buyGemPack(stars) {
  const data = await postJson('/api/invoice', { stars });
  const tg = window.Telegram && window.Telegram.WebApp;
  if (!tg || !tg.openInvoice) throw new Error('openInvoice unavailable');
  const before = wallet.gems;
  return new Promise((resolve) => {
    tg.openInvoice(data.url, async (status) => {
      if (status === 'paid') {
        // Вебхук может прийти на пару секунд позже: спрашиваем кошелёк несколько раз.
        for (let i = 0; i < 10; i += 1) {
          await fetchWallet();
          if (wallet.gems > before) break;
          await new Promise((r) => setTimeout(r, 800));
        }
      }
      resolve(status);
    });
  });
}

/** Открыть платный уровень за Telegram Stars (например, Пляж Занзибара за 100 ⭐). */
export async function buyLocationStars(locationId) {
  const data = await postJson('/api/invoice', { location: locationId });
  const tg = window.Telegram && window.Telegram.WebApp;
  if (!tg || !tg.openInvoice) throw new Error('openInvoice unavailable');
  return new Promise((resolve) => {
    tg.openInvoice(data.url, async (status) => {
      if (status === 'paid') {
        // Вебхук может прийти на пару секунд позже: спрашиваем кошелёк несколько раз.
        for (let i = 0; i < 10; i += 1) {
          await fetchWallet();
          if ((wallet.locations || []).includes(locationId)) break;
          await new Promise((r) => setTimeout(r, 800));
        }
      }
      resolve(status);
    });
  });
}

/** Купить товар из «Платного скарба» за алмазы. */
export async function buyGemItem(item) {
  const data = await postJson('/api/buy', { item });
  return data.wallet || wallet;
}

/** Потратить один заряд расходуемого товара. */
export async function useGemItem(item) {
  const data = await postJson('/api/use', { item });
  return data.wallet || wallet;
}

/** «Начать сначала»: стереть сохранение и на сервере.
 *  Возвращает Promise: перезагрузку ждём, пока сервер не ответит
 *  (или пока не пройдёт 3 секунды без сети). */
export function resetServerSave() {
  if (!online) return Promise.resolve();
  pending = null;
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  let request;
  try {
    request = fetch('/api/save', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ initData, reset: true }),
      keepalive: true,
    })
      .then((response) => response.json().catch(() => null))
      .catch(() => null);
  } catch (e) {
    /* сеть недоступна */
    return Promise.resolve();
  }
  const wait = new Promise((resolve) => setTimeout(resolve, 3000));
  return Promise.race([request, wait]);
}

// Если игрок свернул Telegram или закрыл вкладку — сохранение уже уходит.
window.addEventListener('pagehide', flushNow);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushNow();
});
