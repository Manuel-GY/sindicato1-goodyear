import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const assetsDir = join(root, "assets");
const indexPath = join(root, "data", "knowledge-index.json");
const bucket = "sindicato1-documents";
const isRemote = process.argv.includes("--remote");
const targetFlag = isRemote ? "--remote" : "--local";
const wranglerScript = join(root, "node_modules", "wrangler", "bin", "wrangler.js");

function putObject(key, filePath, contentType) {
  const args = [
    wranglerScript,
    "r2",
    "object",
    "put",
    `${bucket}/${key}`,
    "--file",
    filePath,
    "--content-type",
    contentType,
    targetFlag
  ];
  console.log(`Subiendo ${key} a R2 (${isRemote ? "nube" : "local"})...`);
  execFileSync(process.execPath, args, {
    cwd: root,
    stdio: "inherit",
    env: {
      ...process.env,
      NODE_OPTIONS: [process.env.NODE_OPTIONS, "--use-system-ca"].filter(Boolean).join(" ")
    }
  });
}

if (!existsSync(indexPath)) {
  throw new Error("No existe data/knowledge-index.json. Ejecuta primero: node scripts/build-knowledge.mjs");
}

putObject("knowledge-index.json", indexPath, "application/json; charset=utf-8");

if (existsSync(assetsDir)) {
  const pdfs = (await readdir(assetsDir)).filter((name) => name.toLowerCase().endsWith(".pdf")).sort();
  for (const pdf of pdfs) {
    putObject(pdf, join(assetsDir, pdf), "application/pdf");
  }
}

console.log(`Sincronización R2 (${isRemote ? "remota" : "local"}) completada.`);
