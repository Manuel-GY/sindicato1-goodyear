import { copyFile, mkdir, readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const target = join(root, "public");
const allowed = ["index.html", "styles.css", "app.js"];
await mkdir(target, { recursive: true });
const unexpected = (await readdir(target)).filter(name => !allowed.includes(name));
if (unexpected.length) throw new Error("La carpeta public contiene archivos adicionales; revísalos antes de generar la web.");
for (const name of allowed) {
  await copyFile(join(root, name), join(target, name));
}
console.log("Sitio público generado; no se copiaron PDF ni datos privados.");
