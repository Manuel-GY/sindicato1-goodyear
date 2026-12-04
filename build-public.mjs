import { copyFile, mkdir, readdir } from "node:fs/promises";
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

for (const name of ["index.html", "styles.css", "app.js"]) {
  await copyFile(join(root, name), join(target, name));
}
for (const name of allowedImg) {
  await copyFile(join(root, "img", name), join(target, "img", name));
}

console.log("Sitio público generado (incluyendo logo oficial); no se copiaron PDF ni datos privados.");
