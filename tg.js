// ============================================================================
//  TELEGRAM: проверка Mini App, вебхук бота, сохранения игроков и статистика.
//
//  Всё хранится в DATA_DIR (на BotHost это /app/data), файл players.json.
//  Без BOT_TOKEN сервер работает как раньше: только отдаёт статику игры.
// ============================================================================
import { createHmac, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

const TOKEN = process.env.BOT_TOKEN || "";
const SECRET = process.env.BOT_WEBHOOK_SECRET || "";
const PUBLIC_URL = (process.env.PUBLIC_URL || "").replace(/\/+$/, "");
const DATA_DIR = process.env.DATA_DIR || join(process.cwd(), "data");
const API_BASE = process.env.TELEGRAM_API_BASE || "https://api.telegram.org";
const PLAYERS_FILE = join(DATA_DIR, "players.json");

// Мини-приложение может прислать сохранение; больше 64 КБ не принимаем.
const MAX_SAVE_BYTES = 64 * 1024;

// День считается по Минску (UTC+3), чтобы «сегодня» совпадало с календарём.
function dayKey(time = Date.now()) {
  return new Date(time + 3 * 3600 * 1000).toISOString().slice(0, 10);
}

// --- Хранилище --------------------------------------------------------------

let players = {};
let writeChain = Promise.resolve();
let writeTimer = null;

async function loadPlayers() {
  try {
    const raw = await readFile(PLAYERS_FILE, "utf8");
    const data = JSON.parse(raw);
    if (data && data.players && typeof data.players === "object") players = data.players;
    console.log(`Players loaded: ${Object.keys(players).length}`);
  } catch (error) {
    if (error.code !== "ENOENT") console.error("Players file is broken:", error.message);
  }
}

/** Записать файл сейчас; вызовы идут по очереди, чтобы не потерять данные. */
export function flushPlayers() {
  writeChain = writeChain
    .catch(() => {})
    .then(async () => {
      await mkdir(DATA_DIR, { recursive: true });
      const tmp = `${PLAYERS_FILE}.tmp`;
      await writeFile(tmp, JSON.stringify({ updatedAt: new Date().toISOString(), players }, null, 1));
      await rename(tmp, PLAYERS_FILE);
    })
    .catch((error) => console.error("Players save failed:", error.message));
  return writeChain;
}

function scheduleFlush() {
  if (writeTimer) return;
  writeTimer = setTimeout(() => {
    writeTimer = null;
    flushPlayers();
  }, 500);
  writeTimer.unref?.();
}

// --- Telegram API -----------------------------------------------------------

async function tgApi(method, payload) {
  if (!TOKEN) throw new Error("BOT_TOKEN is not set");
  const response = await fetch(`${API_BASE}/bot${TOKEN}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await response.json().catch(() => ({ ok: false, description: `HTTP ${response.status}` }));
  if (!data || !data.ok) throw new Error(`${method}: ${(data && data.description) || "failed"}`);
  return data.result;
}

// --- Проверка initData ------------------------------------------------------

/**
 * Проверяет подпись initData из окна Telegram и возвращает объект user.
 * Алгоритм из документации Telegram Mini Apps.
 */
export function verifyInitData(initData) {
  if (!TOKEN || typeof initData !== "string" || !initData) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return null;
  params.delete("hash");

  const pairs = [...params.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const checkString = pairs.map(([key, value]) => `${key}=${value}`).join("\n");
  const secretKey = createHmac("sha256", "WebAppData").update(TOKEN).digest();
  const expected = createHmac("sha256", secretKey).update(checkString).digest("hex");

  const a = Buffer.from(hash, "hex");
  const b = Buffer.from(expected, "hex");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  try {
    const user = JSON.parse(params.get("user") || "null");
    if (!user || !user.id) return null;
    return user;
  } catch {
    return null;
  }
}

// --- Игроки -----------------------------------------------------------------

function getPlayer(user) {
  const id = String(user.id);
  let player = players[id];
  if (!player) {
    player = {
      id,
      firstName: user.first_name || "",
      username: user.username || "",
      firstSeen: new Date().toISOString(),
      lastSeen: new Date().toISOString(),
      visits: 0,
      days: {},
      save: null,
      stars: [],
    };
    players[id] = player;
  }
  if (user.first_name) player.firstName = user.first_name;
  if (user.username) player.username = user.username;
  return player;
}

function isValidSave(save) {
  if (!save || typeof save !== "object" || Array.isArray(save)) return false;
  try {
    return Buffer.byteLength(JSON.stringify(save), "utf8") <= MAX_SAVE_BYTES;
  } catch {
    return false;
  }
}

function dayCount(player, day) {
  return (player.days && player.days[day]) || 0;
}

function playerInfo(player) {
  return {
    id: player.id,
    firstName: player.firstName,
    username: player.username,
    visits: player.visits,
    firstSeen: player.firstSeen,
    lastSeen: player.lastSeen,
  };
}

// --- API для игры -----------------------------------------------------------

/** POST /api/session: вход в игру. Возвращает сохранение с сервера. */
export async function apiSession(body) {
  const user = verifyInitData(body && body.initData);
  if (!user) return { status: 401, body: { ok: false, error: "bad initData" } };

  const player = getPlayer(user);
  const now = new Date().toISOString();
  const today = dayKey();
  player.lastSeen = now;
  player.visits += 1;
  player.days = player.days || {};
  player.days[today] = (player.days[today] || 0) + 1;

  // Первый вход: переносим сохранение из браузера на сервер.
  let migrated = false;
  if (!player.save && isValidSave(body.save)) {
    player.save = body.save;
    migrated = true;
  }

  await flushPlayers();
  console.log(`Session: player ${player.id} (${player.firstName || "без имени"}), visit ${player.visits}${migrated ? ", save migrated" : ""}`);

  return {
    status: 200,
    body: {
      ok: true,
      stats: publicStats(),
      save: player.save || null,
      again: !migrated && player.visits > 1,
    },
  };
}

/** POST /api/save: сохранить прогресс игрока. */
export async function apiSave(body) {
  const user = verifyInitData(body && body.initData);
  if (!user) return { status: 401, body: { ok: false, error: "bad initData" } };
  if (!isValidSave(body.save)) return { status: 400, body: { ok: false, error: "bad save" } };

  const player = getPlayer(user);
  // «Начать сначала»: игрок стирает своё сохранение и на сервере.
  player.save = body.reset === true ? null : body.save;
  player.lastSeen = new Date().toISOString();
  scheduleFlush();
  return { status: 200, body: { ok: true } };
}

/** Короткая сводка для клиента: сколько всего игроков и сколько играли сегодня. */
export function publicStats() {
  const today = dayKey();
  const list = Object.values(players);
  return {
    players: list.length,
    today: list.filter((p) => dayCount(p, today) > 0).length,
  };
}

// --- Вебхук бота ------------------------------------------------------------

export function isTelegramReady() {
  return Boolean(TOKEN && SECRET && PUBLIC_URL);
}

/** Сравнение строк за постоянное время. */
export function secretMatches(value) {
  const a = Buffer.from(String(value || ""));
  const b = Buffer.from(SECRET);
  return SECRET.length > 0 && a.length === b.length && timingSafeEqual(a, b);
}

export function webhookPathSecret(pathname) {
  const match = /^\/tg\/([^/]+)\/?$/.exec(pathname || "");
  return match ? match[1] : "";
}

const BOT_SHORT_DESCRIPTION =
  "Магнит, верёвка и клады на дне. Бросай, тяни, ищи. Восемь мест, пираты, сундуки и тайны под водой.";

const BOT_DESCRIPTION =
  "Ты стоишь на берегу. В руках — магнит и верёвка. Под тёмной водой лежит то, что кто-то потерял: монеты, ключи, сундуки… и кое-что, что искать не просили.\n\n" +
  "Один бросок — и магнит тянет на дно. Другой — и ты вытаскиваешь на берег чужую тайну. Но дно не любит гостей: рыба, коряги и течение только и ждут, чтобы запутать верёвку.\n\n" +
  "Восемь мест: от фонтанов Минска до пиратской лагуны на Мальдивах. В каждом — своя легенда и свой клад, к которому ещё нужно найти ключ.\n\n" +
  "Нажми «Открыть» — и узнаешь, что на дне.";

async function replyWelcome(chatId, isPrivate) {
  const text =
    "🧲 Ты стоишь на берегу. В руках — магнит и верёвка.\n\n" +
    "Под тёмной водой лежит то, что кто-то потерял: монеты, ключи, сундуки… и кое-что, что искать не просили.\n\n" +
    "Один бросок — и магнит тянет на дно. Другой — и ты вытаскиваешь на берег чужую тайну. Но дно не любит гостей: рыба, коряги и течение только и ждут, чтобы запутать верёвку.\n\n" +
    "Восемь мест. От фонтанов Минска до пиратской лагуны на Мальдивах. В каждом — своя легенда и свой клад, к которому ещё нужно найти ключ.\n\n" +
    "Нажми «Играть» — и узнаешь, что на дне.";
  const markup = isPrivate
    ? { inline_keyboard: [[{ text: "🎮 Играть", web_app: { url: PUBLIC_URL } }]] }
    : undefined;
  await tgApi("sendMessage", { chat_id: chatId, text, ...(markup ? { reply_markup: markup } : {}) });
}

/** Обработка одного обновления (update) от Telegram. */
export async function handleUpdate(update) {
  if (!update) return;

  // Оплата Stars: заявку подтверждаем сразу; сам товар выдаётся на successful_payment.
  if (update.pre_checkout_query) {
    await tgApi("answerPreCheckoutQuery", {
      pre_checkout_query_id: update.pre_checkout_query.id,
      ok: true,
    }).catch((error) => console.error("answerPreCheckoutQuery:", error.message));
    return;
  }

  if (update.successful_payment) {
    const payment = update.successful_payment;
    console.log("successful_payment:", payment.telegram_payment_charge_id, payment.invoice_payload);
    return;
  }

  const message = update.message;
  if (!message) return;

  const text = typeof message.text === "string" ? message.text.trim() : "";
  const chatId = message.chat && message.chat.id;
  if (!chatId) return;
  const isPrivate = message.chat.type === "private";

  if (/^\/start(@\w+)?(\s|$)/.test(text)) {
    if (!PUBLIC_URL) return;
    await replyWelcome(chatId, isPrivate).catch((error) => console.error("sendMessage:", error.message));
  }
}

// --- Запуск -----------------------------------------------------------------

/** Ставит вебхук при старте сервера. Ошибки пишем в лог, сервер не падает. */
export async function initTelegram() {
  await loadPlayers();
  if (!TOKEN) {
    console.log("Telegram: BOT_TOKEN is not set, bot is off");
    return;
  }
  if (!SECRET || !PUBLIC_URL) {
    console.log("Telegram: BOT_WEBHOOK_SECRET or PUBLIC_URL is not set, webhook is not set");
    return;
  }
  try {
    await tgApi("setWebhook", {
      url: `${PUBLIC_URL}/tg/${SECRET}`,
      secret_token: SECRET,
      allowed_updates: ["message", "pre_checkout_query"],
    });
    console.log(`Telegram: webhook is set to ${PUBLIC_URL}/tg/<secret>`);
  } catch (error) {
    console.error("Telegram: setWebhook failed:", error.message);
  }
  // Описание бота в профиле: показывается до нажатия «Старт».
  await tgApi("setMyShortDescription", { short_description: BOT_SHORT_DESCRIPTION }).catch((error) =>
    console.error("Telegram: setMyShortDescription failed:", error.message),
  );
  await tgApi("setMyDescription", { description: BOT_DESCRIPTION }).catch((error) =>
    console.error("Telegram: setMyDescription failed:", error.message),
  );
}

// --- Статистика -------------------------------------------------------------

function weekKeys() {
  const keys = [];
  const now = Date.now();
  for (let i = 6; i >= 0; i -= 1) keys.push(dayKey(now - i * 24 * 3600 * 1000));
  return keys;
}

export function compactStats() {
  const list = Object.values(players);
  const today = dayKey();
  const week = new Set(weekKeys());
  let stars = 0;
  let visits = 0;
  for (const p of list) {
    visits += p.visits || 0;
    stars += (p.stars || []).length;
  }
  return {
    total: list.length,
    activeToday: list.filter((p) => dayCount(p, today) > 0).length,
    newToday: list.filter((p) => p.firstSeen && dayKey(Date.parse(p.firstSeen)) === today).length,
    activeWeek: list.filter((p) => Object.keys(p.days || {}).some((d) => week.has(d))).length,
    visits,
    stars,
  };
}

const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);

function formatTime(iso) {
  if (!iso) return "—";
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return "—";
  return new Date(time + 3 * 3600 * 1000).toISOString().slice(0, 16).replace("T", " ") + " (МСК)";
}

/** HTML-страница статистики. */
export function statsPage() {
  const s = compactStats();
  const list = Object.values(players);
  const today = dayKey();
  const recent = [...list].sort((a, b) => (b.lastSeen || "").localeCompare(a.lastSeen || "")).slice(0, 30);
  const dayRows = weekKeys()
    .slice()
    .reverse()
    .map((day) => {
      const active = list.filter((p) => dayCount(p, day) > 0).length;
      const fresh = list.filter((p) => p.firstSeen && dayKey(Date.parse(p.firstSeen)) === day).length;
      return `<tr><td>${day}</td><td>${active}</td><td>${fresh}</td></tr>`;
    })
    .join("");

  const playerRows = recent
    .map((p) => {
      const name = escapeHtml(p.firstName || "без имени") + (p.username ? ` <span class="muted">@${escapeHtml(p.username)}</span>` : "");
      return `<tr><td>${name}</td><td>${p.visits || 0}</td><td>${dayCount(p, today)}</td><td>${(p.stars || []).length}</td><td>${formatTime(p.lastSeen)}</td></tr>`;
    })
    .join("");

  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex" />
<title>Статистика · Магнитная лихорадка</title>
<style>
  body { margin: 0; padding: 24px 16px 48px; background: #08141b; color: #f5ecdc; font: 15px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { max-width: 900px; margin: 0 auto; }
  h1 { margin: 0 0 4px; font-size: 22px; letter-spacing: .04em; }
  .sub { color: #8aa3ad; font-size: 13px; margin-bottom: 20px; }
  .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px; margin-bottom: 24px; }
  .card { background: #10222c; border: 1px solid #1d3a47; border-radius: 12px; padding: 12px 14px; }
  .card b { display: block; font-size: 26px; line-height: 1.15; }
  .card span { color: #8aa3ad; font-size: 12px; }
  h2 { font-size: 15px; margin: 26px 0 8px; color: #9fd6c4; letter-spacing: .05em; text-transform: uppercase; }
  table { width: 100%; border-collapse: collapse; background: #10222c; border-radius: 12px; overflow: hidden; }
  th, td { text-align: left; padding: 8px 12px; border-bottom: 1px solid #1a303c; font-size: 13px; }
  th { color: #8aa3ad; font-weight: 600; }
  tr:last-child td { border-bottom: 0; }
  .muted { color: #6f8a95; }
  .empty { color: #8aa3ad; padding: 14px; }
  a { color: #9fd6c4; }
</style>
</head>
<body>
<main>
  <h1>МАГНИТНАЯ ЛИХОРАДКА · СТАТИСТИКА</h1>
  <div class="sub">Обновлено: ${formatTime(new Date().toISOString())}</div>

  <div class="cards">
    <div class="card"><b>${s.total}</b><span>игроков всего</span></div>
    <div class="card"><b>${s.activeToday}</b><span>играли сегодня</span></div>
    <div class="card"><b>${s.newToday}</b><span>новых сегодня</span></div>
    <div class="card"><b>${s.activeWeek}</b><span>играли за 7 дней</span></div>
    <div class="card"><b>${s.visits}</b><span>всего заходов</span></div>
    <div class="card"><b>${s.stars}</b><span>покупок за звёзды</span></div>
  </div>

  <h2>По дням</h2>
  <table>
    <tr><th>День</th><th>Играли</th><th>Новые</th></tr>
    ${dayRows}
  </table>

  <h2>Последние 30 игроков</h2>
  <table>
    <tr><th>Игрок</th><th>Заходов</th><th>Сегодня</th><th>Покупок за ⭐</th><th>Последний вход</th></tr>
    ${playerRows || '<tr><td colspan="5" class="empty">Пока никто не заходил.</td></tr>'}
  </table>

  <p class="sub" style="margin-top:20px">Страница закрыта ключом из адреса. Не пересылайте ссылку другим.</p>
</main>
</body>
</html>`;
}
