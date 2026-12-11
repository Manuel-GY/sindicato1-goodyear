import { createHash } from "node:crypto";
import { copyFile, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const target = join(root, "public");
const allowedRoot = ["index.html", "styles.css", "app.js", "img"];
const allowedImg = ["logo-sindicato.png", "logo-center.png", "logo-rays.png"];

await mkdir(join(target, "img"), { recursive: true });

const unexpectedRoot = (await readdir(target)).filter((name) => !allowedRoot.includes(name));
if (unexpectedRoot.length) {
  throw new Error(
    "La carpeta public contiene archivos adicionales; revísalos antes de generar la web."
  );
}

const unexpectedImg = (await readdir(join(target, "img"))).filter(
  (name) => !allowedImg.includes(name)
);
if (unexpectedImg.length) {
  throw new Error(
    "La carpeta public/img contiene archivos adicionales; revísalos antes de generar la web."
  );
}

function shortHash(buffer) {
  return createHash("sha256").update(buffer).digest("hex").slice(0, 8);
}

const cssBuf = await readFile(join(root, "styles.css"));
const jsBuf = await readFile(join(root, "app.js"));
const cssVersion = shortHash(cssBuf);
const jsVersion = shortHash(jsBuf);

const rawHtml = await readFile(join(root, "index.html"), "utf8");
const versionedHtml = rawHtml
  .replace('href="styles.css"', `href="styles.css?v=${cssVersion}"`)
  .replace('src="app.js"', `src="app.js?v=${jsVersion}"`);

await writeFile(join(target, "index.html"), versionedHtml, "utf8");
await writeFile(join(target, "styles.css"), cssBuf);
await writeFile(join(target, "app.js"), jsBuf);

for (const name of allowedImg) {
  await copyFile(join(root, "img", name), join(target, "img", name));
}

console.log(
  `Sitio público generado (css=${cssVersion}, js=${jsVersion}, logos optimizados); no se copiaron PDF ni datos privados.`
);
