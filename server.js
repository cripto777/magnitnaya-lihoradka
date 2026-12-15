// Node web server for hosting the game outside Cloudflare (for example on bothost.ru).
// It serves the static build from ./public, the game API for Telegram players,
// the bot webhook and a private stats page.
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
  apiBuyItem,
  apiInvoice,
  apiSave,
  apiSession,
  apiUseItem,
  apiWallet,
  handleUpdate,
  initTelegram,
  isTelegramReady,
  secretMatches,
  statsPage,
  webhookPathSecret,
} from "./tg.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "public");
const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || "0.0.0.0";

// Ограничение размера тела запроса для API.
const MAX_BODY = 80 * 1024;

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json",
};

async function findFile(urlPath) {
  const clean = decodeURIComponent(urlPath.split("?")[0]);
  const rel = normalize(clean).replace(/^([/\\])+/, "");
  if (rel.split(sep).includes("..")) return null;
  const file = join(root, rel);
  if (!file.startsWith(root)) return null;
  try {
    const info = await stat(file);
    if (info.isFile()) return { file, size: info.size };
    if (info.isDirectory()) {
      const index = join(file, "index.html");
      const indexInfo = await stat(index);
      if (indexInfo.isFile()) return { file: index, size: indexInfo.size };
    }
  } catch {
    // Not found: the caller falls back to index.html.
  }
  return null;
}

function sendJson(response, status, data) {
  const text = JSON.stringify(data);
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(text),
    "Cache-Control": "no-store",
  });
  response.end(text);
}

/** Читает JSON-тело запроса. Возвращает null, если оно не JSON или слишком большое. */
function readJson(request) {
  return new Promise((resolve) => {
    const chunks = [];
    let size = 0;
    let tooBig = false;
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        tooBig = true;
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => {
      if (tooBig) return resolve(null);
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch {
        resolve(null);
      }
    });
    request.on("error", () => resolve(null));
  });
}

async function handlePost(request, response, pathname) {
  // Вебхук бота: POST /tg/<секрет>?secret=<секрет>.
  const pathSecret = webhookPathSecret(pathname);
  if (pathSecret) {
    // Telegram шлёт секрет и в адресе, и в заголовке; проверяем оба.
    const header = request.headers["x-telegram-bot-api-secret-token"];
    if (!secretMatches(pathSecret) || !secretMatches(header)) {
      response.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Forbidden");
      return;
    }
    const update = await readJson(request);
    response.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("ok");
    if (update) {
      handleUpdate(update).catch((error) => console.error("Webhook update failed:", error.message));
    }
    return;
  }

  const apiRoutes = {
    "/api/session": apiSession,
    "/api/save": apiSave,
    "/api/wallet": apiWallet,
    "/api/invoice": apiInvoice,
    "/api/buy": apiBuyItem,
    "/api/use": apiUseItem,
  };
  if (apiRoutes[pathname]) {
    const body = await readJson(request);
    if (!body) {
      sendJson(response, 400, { ok: false, error: "bad json" });
      return;
    }
    const result = await apiRoutes[pathname](body);
    sendJson(response, result.status, result.body);
    return;
  }

  response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  response.end("Not Found");
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url || "/", "http://localhost");
  const pathname = url.pathname;

  if (request.method === "POST") {
    await handlePost(request, response, pathname);
    return;
  }

  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD, POST" });
    response.end("Method Not Allowed");
    return;
  }

  if (pathname === "/health" || pathname === "/healthz") {
    response.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("ok");
    return;
  }

  // Статистика: /stats?key=<BOT_WEBHOOK_SECRET>
  if (pathname === "/stats") {
    const key = url.searchParams.get("key") || "";
    if (!isTelegramReady() || !secretMatches(key)) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Not Found");
      return;
    }
    const html = statsPage();
    response.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Length": Buffer.byteLength(html),
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
    });
    if (request.method === "HEAD") response.end();
    else response.end(html);
    return;
  }

  const found = (await findFile(request.url || "/")) || (await findFile("/index.html"));
  if (!found) {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Not Found");
    return;
  }

  const ext = extname(found.file).toLowerCase();
  const isHtml = ext === ".html";
  const isStamp = found.file.endsWith("build.json");
  response.writeHead(200, {
    "Content-Type": types[ext] || "application/octet-stream",
    "Content-Length": found.size,
    "Cache-Control": isHtml || isStamp ? "no-cache" : "public, max-age=3600",
    "X-Content-Type-Options": "nosniff",
  });

  if (request.method === "HEAD") {
    response.end();
    return;
  }

  createReadStream(found.file).pipe(response);
});

let retries = 0;

function start() {
  server.listen(port, host);
}

server.once("listening", () => {
  retries = 0;
  console.log(`Game server on http://${host}:${port}`);
});

// Hosting panels often start the new process before the old one lets go of the port.
// Wait for the port instead of crashing, up to about one minute.
server.on("error", (error) => {
  if (error.code === "EADDRINUSE" && retries < 60) {
    retries += 1;
    console.log(`Port ${port} is busy, retry ${retries} of 60 in 1 s`);
    setTimeout(start, 1000);
    return;
  }
  console.error(error);
  process.exit(1);
});

for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  });
}

initTelegram().catch((error) => console.error("Telegram start failed:", error.message));
start();
