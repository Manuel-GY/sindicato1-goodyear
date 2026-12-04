import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { basename, dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const knowledgeDir = join(root, "knowledge");
const assetsDir = join(root, "assets");
const dataDir = join(root, "data");
const bundlePath = join(root, "cloudflare", "knowledge-bundle.mjs");
const fullIndexPath = join(dataDir, "knowledge-index.json");
const localBundlePath = join(dataDir, "local-knowledge.mjs");
const pdfHelperPath = join(root, "scripts", "extract-pdf.py");

const MAX_CHUNK_CHARS = 1800;

function slugify(value) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "documento";
}

function titleFromFilename(filename) {
  const base = basename(filename, extname(filename)).replace(/^\d+[-_]?/, "");
  return base
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function inferCategory(name) {
  const normalized = slugify(name);
  if (normalized.includes("contrato") || normalized.includes("convenio-colectivo")) return "contrato";
  if (normalized.includes("turno") || normalized.includes("jornada")) return "turnos";
  if (normalized.includes("beneficio") || normalized.includes("bono") || normalized.includes("convenio")) return "beneficios";
  if (normalized.includes("directiva") || normalized.includes("contacto")) return "directiva";
  if (normalized.includes("estatuto") || normalized.includes("reglamento")) return "estatutos";
  if (normalized.includes("comunicado") || normalized.includes("acta") || normalized.includes("asamblea")) return "comunicados";
  return "institucional";
}

function parseFrontmatter(raw) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) return { meta: {}, body: raw };
  const meta = {};
  for (const line of match[1].split(/\r?\n/)) {
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    const val = line.slice(idx + 1).trim().replace(/^["']|["']$/g, "");
    if (key) meta[key] = val;
  }
  return { meta, body: raw.slice(match[0].length) };
}

function cleanText(text) {
  return text
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function splitLongText(text, maxChars = MAX_CHUNK_CHARS) {
  if (text.length <= maxChars) return [text];
  const paragraphs = text.split(/\n{2,}/);
  const parts = [];
  let current = "";
  for (const paragraph of paragraphs) {
    if (!paragraph.trim()) continue;
    if (current && current.length + paragraph.length + 2 > maxChars) {
      parts.push(current.trim());
      current = paragraph;
    } else {
      current = current ? `${current}\n\n${paragraph}` : paragraph;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function parseMarkdown(filename, raw) {
  const { meta, body } = parseFrontmatter(raw);
  const docId = meta.id || slugify(basename(filename, extname(filename)).replace(/^\d+[-_]?/, ""));
  const h1Match = body.match(/^#\s+(.+)$/m);
  const title = meta.title || (h1Match ? h1Match[1].trim() : titleFromFilename(filename));
  const category = meta.category || inferCategory(docId);
  const portalSection = meta.portalSection || null;
  const href = meta.href || null;

  const cleaned = cleanText(body.replace(/^#\s+.+$/m, ""));
  const sections = cleaned.split(/^##\s+/m);
  const chunks = [];

  sections.forEach((block, index) => {
    const trimmed = block.trim();
    if (!trimmed) return;
    let sectionTitle = "Resumen general";
    let content = trimmed;
    if (index > 0) {
      const nl = trimmed.indexOf("\n");
      if (nl === -1) {
        sectionTitle = trimmed;
        content = "";
      } else {
        sectionTitle = trimmed.slice(0, nl).trim();
        content = trimmed.slice(nl + 1).trim();
      }
    }
    if (!content) return;
    const parts = splitLongText(content);
    parts.forEach((part, partIndex) => {
      const suffix = parts.length > 1 ? ` (parte ${partIndex + 1})` : "";
      chunks.push({
        id: `${docId}#${chunks.length + 1}`,
        docId,
        title,
        category,
        section: `${sectionTitle}${suffix}`,
        page: null,
        portalSection,
        href,
        sourceType: "markdown",
        text: part
      });
    });
  });

  return {
    document: { docId, title, category, portalSection, href, sourceType: "markdown", chunks: chunks.length },
    chunks
  };
}

function parseJsonKnowledge(filename, raw) {
  const data = JSON.parse(raw);
  const defaultDocId = slugify(basename(filename, extname(filename)));
  const defaultTitle = titleFromFilename(filename);

  if (Array.isArray(data)) {
    const category = inferCategory(defaultDocId);
    const chunks = data
      .filter((item) => item && typeof item.text === "string" && item.text.trim())
      .map((item, idx) => ({
        id: `${item.docId || defaultDocId}#${idx + 1}`,
        docId: item.docId || defaultDocId,
        title: item.title || defaultTitle,
        category: item.category || category,
        section: item.section || (item.n ? `Página ${item.n}` : `Sección ${idx + 1}`),
        page: typeof item.page === "number" ? item.page : typeof item.n === "number" ? item.n : null,
        portalSection: item.portalSection || null,
        href: item.href || null,
        sourceType: "json",
        text: cleanText(item.text)
      }));
    return {
      document: { docId: defaultDocId, title: defaultTitle, category, portalSection: null, href: null, sourceType: "json", chunks: chunks.length },
      chunks
    };
  }

  const docId = data.docId || defaultDocId;
  const title = data.title || defaultTitle;
  const category = data.category || inferCategory(docId);
  const portalSection = data.portalSection || null;
  const href = data.href || null;
  const items = Array.isArray(data.items) ? data.items : Array.isArray(data.chunks) ? data.chunks : [];

  const chunks = items
    .filter((item) => item && typeof item.text === "string" && item.text.trim())
    .map((item, idx) => ({
      id: `${docId}#${idx + 1}`,
      docId,
      title,
      category: item.category || category,
      section: item.section || `Entrada ${idx + 1}`,
      page: typeof item.page === "number" ? item.page : null,
      portalSection: item.portalSection || portalSection,
      href: item.href || href,
      sourceType: "json",
      text: cleanText(item.text)
    }));

  return {
    document: { docId, title, category, portalSection, href, sourceType: "json", chunks: chunks.length },
    chunks
  };
}

function parsePlainText(filename, raw) {
  const docId = slugify(basename(filename, extname(filename)).replace(/^\d+[-_]?/, ""));
  const title = titleFromFilename(filename);
  const category = inferCategory(docId);
  const parts = splitLongText(cleanText(raw));
  const chunks = parts.map((part, idx) => ({
    id: `${docId}#${idx + 1}`,
    docId,
    title,
    category,
    section: parts.length > 1 ? `Sección ${idx + 1}` : "Documento completo",
    page: null,
    portalSection: null,
    href: null,
    sourceType: "text",
    text: part
  }));
  return {
    document: { docId, title, category, portalSection: null, href: null, sourceType: "text", chunks: chunks.length },
    chunks
  };
}

function extractPdfPages(pdfPath) {
  const commands = ["python", "python3", "py"];
  let lastError = null;
  for (const cmd of commands) {
    try {
      const output = execFileSync(cmd, [pdfHelperPath, pdfPath], {
        encoding: "utf8",
        maxBuffer: 32 * 1024 * 1024
      });
      const parsed = JSON.parse(output);
      if (parsed.error) throw new Error(parsed.error);
      return parsed.pages || [];
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(`No se pudo extraer texto del PDF ${basename(pdfPath)}: ${lastError?.message || "Python no disponible"}`);
}

async function loadEditableKnowledge() {
  const documents = [];
  const chunks = [];
  if (!existsSync(knowledgeDir)) return { documents, chunks };

  const files = (await readdir(knowledgeDir)).sort();
  for (const file of files) {
    const fullPath = join(knowledgeDir, file);
    const ext = extname(file).toLowerCase();
    if (![".md", ".json", ".txt"].includes(ext)) continue;
    const raw = await readFile(fullPath, "utf8");
    let parsed;
    if (ext === ".md") parsed = parseMarkdown(file, raw);
    else if (ext === ".json") parsed = parseJsonKnowledge(file, raw);
    else parsed = parsePlainText(file, raw);

    if (parsed.chunks.length) {
      documents.push(parsed.document);
      chunks.push(...parsed.chunks);
    }
  }
  return { documents, chunks };
}

async function loadAssetPdfs() {
  const documents = [];
  const chunks = [];
  if (!existsSync(assetsDir)) return { documents, chunks };

  let manifest = {};
  const manifestPath = join(assetsDir, "manifest.json");
  if (existsSync(manifestPath)) {
    try {
      manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    } catch {
      console.warn("Advertencia: no se pudo leer assets/manifest.json; se usarán metadatos automáticos.");
    }
  }

  const files = (await readdir(assetsDir)).filter((name) => name.toLowerCase().endsWith(".pdf")).sort();
  for (const file of files) {
    const fullPath = join(assetsDir, file);
    const custom = manifest[file] || {};
    const docId = custom.docId || slugify(basename(file, ".pdf"));
    const title = custom.title || titleFromFilename(file);
    const category = custom.category || inferCategory(file);
    const portalSection = custom.portalSection || (category === "turnos" ? "turnos" : "convenio");

    const pages = extractPdfPages(fullPath);
    const docChunks = [];
    for (const page of pages) {
      const cleaned = cleanText(page.text || "");
      if (!cleaned) continue;
      const parts = splitLongText(cleaned, 2200);
      parts.forEach((part, idx) => {
        docChunks.push({
          id: `${docId}#p${page.n}${parts.length > 1 ? `-${idx + 1}` : ""}`,
          docId,
          title,
          category,
          section: `Página ${page.n}${parts.length > 1 ? ` (parte ${idx + 1})` : ""}`,
          page: page.n,
          portalSection,
          href: `assets/${file}#page=${page.n}`,
          sourceType: "pdf",
          text: part
        });
      });
    }

    if (docChunks.length) {
      documents.push({
        docId,
        title,
        category,
        portalSection,
        href: `assets/${file}`,
        sourceType: "pdf",
        pages: pages.length,
        chunks: docChunks.length
      });
      chunks.push(...docChunks);
    }
  }

  return { documents, chunks };
}

export async function buildKnowledge({ includePdfs = true } = {}) {
  const editable = await loadEditableKnowledge();
  const pdfs = includePdfs ? await loadAssetPdfs() : { documents: [], chunks: [] };
  const updatedAt = new Date().toISOString();

  // Safe bundle for tracked repo / demo worker: ONLY includes editable knowledge/ (never private PDFs from assets/).
  const safeIndex = {
    version: 2,
    updatedAt,
    documents: editable.documents,
    chunks: editable.chunks
  };

  // Full index (gitignored in data/): includes editable knowledge/ + private PDFs from assets/ for R2 or local private testing.
  const fullIndex = {
    version: 2,
    updatedAt,
    documents: [...editable.documents, ...pdfs.documents],
    chunks: [...editable.chunks, ...pdfs.chunks]
  };

  await mkdir(dataDir, { recursive: true });
  await writeFile(fullIndexPath, JSON.stringify(fullIndex, null, 2), "utf8");
  const localBundleSource = `// Generado automáticamente en data/ (ignorado por git). Incluye knowledge/ y PDFs locales de assets/.\nexport const LOCAL_KNOWLEDGE_INDEX = ${JSON.stringify(fullIndex, null, 2)};\n`;
  await writeFile(localBundlePath, localBundleSource, "utf8");

  const bundleSource = `// Generado automáticamente por scripts/build-knowledge.mjs desde knowledge/ (sin PDFs privados).\nexport const KNOWLEDGE_INDEX = ${JSON.stringify(safeIndex, null, 2)};\n`;
  await writeFile(bundlePath, bundleSource, "utf8");

  return { safeIndex, fullIndex, pdfCount: pdfs.documents.length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const includePdfs = !process.argv.includes("--no-pdfs");
  const { safeIndex, fullIndex, pdfCount } = await buildKnowledge({ includePdfs });
  console.log(
    `Base de conocimiento indexada: ${safeIndex.documents.length} documentos editables (${safeIndex.chunks.length} secciones) -> cloudflare/knowledge-bundle.mjs`
  );
  console.log(
    `Índice completo (privado, ignorado por git): ${fullIndex.documents.length} documentos (${fullIndex.chunks.length} secciones, ${pdfCount} PDFs desde assets/) -> data/knowledge-index.json`
  );
}
