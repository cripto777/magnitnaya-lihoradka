// Node web server for hosting the game outside Cloudflare (for example on bothost.ru).
// It only serves the static build from ./public and sends index.html for unknown paths.
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "public");
const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || "0.0.0.0";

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

const server = createServer(async (request, response) => {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" });
    response.end("Method Not Allowed");
    return;
  }

  if (request.url === "/health" || request.url === "/healthz") {
    response.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("ok");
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

start();
