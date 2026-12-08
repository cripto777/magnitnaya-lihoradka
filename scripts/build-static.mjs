// Copies the static game (index.html, styles.css, src/, vendor/) into ./public,
// which is the assets directory uploaded by the Sites deploy manifest.
import { cp, mkdir, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const out = join(root, "public");

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

for (const entry of ["index.html", "styles.css", "src", "vendor"]) {
  await cp(join(root, entry), join(out, entry), { recursive: true });
}

console.log(`Static build written to ${out}`);
