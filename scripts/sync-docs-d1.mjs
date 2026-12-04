import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, unlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const assetsDir = join(root, "assets");
const indexPath = join(root, "data", "knowledge-index.json");
const isRemote = process.argv.includes("--remote");
const indexOnly = process.argv.includes("--index-only");
const targetFlag = isRemote ? "--remote" : "--local";
const wranglerScript = join(root, "node_modules", "wrangler", "bin", "wrangler.js");

const CHUNK_RAW_BYTES = 45000; // ~60KB base64 per SQL statement (safe for D1 limits)

function runSqlFile(sqlFile) {
  execFileSync(
    process.execPath,
    [wranglerScript, "d1", "execute", "sindicato1-db", targetFlag, "--file", sqlFile],
    {
      cwd: root,
      stdio: "inherit",
      env: {
        ...process.env,
        NODE_OPTIONS: [process.env.NODE_OPTIONS, "--use-system-ca"].filter(Boolean).join(" ")
      }
    }
  );
}

async function uploadToD1(key, filePath, contentType) {
  const bytes = await readFile(filePath);
  const esc = (v) => String(v).replaceAll("'", "''");
  const totalChunks = Math.max(1, Math.ceil(bytes.length / CHUNK_RAW_BYTES));
  console.log(
    `Subiendo ${key} (${Math.round(bytes.length / 1024)} KB en ${totalChunks} bloque(s)) a D1 (${isRemote ? "nube" : "local"})...`
  );

  await mkdir(join(root, "data"), { recursive: true });
  const tmpMeta = join(root, "data", ".tmp-doc-meta.sql");
  const metaSql = `DELETE FROM document_chunks WHERE doc_key = '${esc(key)}';
INSERT INTO documents (doc_key, content_type, byte_length, updated_at)
VALUES ('${esc(key)}', '${esc(contentType)}', ${bytes.length}, datetime('now'))
ON CONFLICT(doc_key) DO UPDATE SET
  content_type = excluded.content_type,
  byte_length = excluded.byte_length,
  updated_at = datetime('now');
`;

  await writeFile(tmpMeta, metaSql, "utf8");
  try {
    runSqlFile(tmpMeta);
  } finally {
    await unlink(tmpMeta).catch(() => {});
  }

  for (let i = 0; i < totalChunks; i += 1) {
    const slice = bytes.subarray(i * CHUNK_RAW_BYTES, (i + 1) * CHUNK_RAW_BYTES);
    const b64 = slice.toString("base64");
    const tmpChunk = join(root, "data", ".tmp-doc-chunk.sql");
    const chunkSql = `INSERT INTO document_chunks (doc_key, chunk_index, data_base64)
VALUES ('${esc(key)}', ${i}, '${b64}');
`;
    await writeFile(tmpChunk, chunkSql, "utf8");
    try {
      runSqlFile(tmpChunk);
    } finally {
      await unlink(tmpChunk).catch(() => {});
    }
  }
}

if (!existsSync(indexPath)) {
  throw new Error("No existe data/knowledge-index.json. Ejecuta primero: node scripts/build-knowledge.mjs");
}

await uploadToD1("knowledge-index.json", indexPath, "application/json; charset=utf-8");

if (!indexOnly && existsSync(assetsDir)) {
  const pdfs = (await readdir(assetsDir)).filter((name) => name.toLowerCase().endsWith(".pdf")).sort();
  for (const pdf of pdfs) {
    await uploadToD1(pdf, join(assetsDir, pdf), "application/pdf");
  }
}

console.log(`Sincronización D1 (${isRemote ? "remota" : "local"}) completada.`);
