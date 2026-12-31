// Copies the static game (index.html, styles.css, src/, vendor/) into ./public,
// which is the assets directory uploaded by the Sites deploy manifest.
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const out = join(root, "public");

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

for (const entry of ["index.html", "styles.css", "preview.jpg", "src", "vendor"]) {
  await cp(join(root, entry), join(out, entry), { recursive: true });
}

// Метка сборки: по ней видно, встал ли новый деплой на хостинге.
// Версия берётся из index.html (ссылка styles.css?v=N).
const html = await readFile(join(out, "index.html"), "utf8");
const version = (html.match(/styles\.css\?v=(\d+)/) || [])[1] || "";

await writeFile(
  join(out, "build.json"),
  JSON.stringify({ version, date: new Date().toISOString() }, null, 2) + "\n",
);

console.log(`Static build written to ${out}`);
