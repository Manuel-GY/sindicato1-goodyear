const REPORT_TYPES = new Set(["denuncia", "sugerencia", "mejora"]);
const REPORT_CATEGORIES = new Set([
  "seguridad",
  "turnos",
  "beneficios",
  "trato_laboral",
  "gestion_sindical",
  "otro"
]);
const REPORT_STATUSES = new Set([
  "recibido",
  "en_revision",
  "en_gestion",
  "resuelto",
  "cerrado"
]);

const NEWS_CATEGORIES = new Set([
  "urgente",
  "asamblea",
  "beneficio",
  "actividad",
  "comunicado"
]);

const ALLOWED_ATTACHMENT_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf"
]);

const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_JSON_BODY_BYTES = 3.5 * 1024 * 1024; // ~3.5 MB (2 MB base64 + JSON metadata)
const CHUNK_RAW_BYTES = 45000; // ~60 KB base64 per chunk (safe for D1 limits)
const TRACKING_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function jsonNoStore(data, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    }
  });
}

async function readJsonBodyWithLimit(request, maxBytes = MAX_JSON_BODY_BYTES) {
  const cl = Number(request.headers.get("Content-Length") || 0);
  if (cl > maxBytes) {
    return { ok: false, status: 413, error: "El envío excede el tamaño máximo permitido." };
  }
  const text = await request.text();
  if (text.length > maxBytes) {
    return { ok: false, status: 413, error: "El envío excede el tamaño máximo permitido." };
  }
  try {
    return { ok: true, body: JSON.parse(text) };
  } catch {
    return { ok: false, status: 400, error: "Solicitud inválida." };
  }
}

function matchesMagicBytes(bytes, mimeType) {
  if (!bytes || bytes.length < 4) return false;
  if (mimeType === "application/pdf") {
    return bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46; // %PDF
  }
  if (mimeType === "image/png") {
    return (
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }
  if (mimeType === "image/jpeg") {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mimeType === "image/webp") {
    return (
      bytes.length >= 12 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    );
  }
  return false;
}

function isMissingTableError(error) {
  const msg = String(error?.message || error || "");
  return /no such table/i.test(msg);
}

function sanitizeFilename(name, fallback = "adjunto") {
  const cleaned = String(name || "")
    .replace(/[\r\n"\\/:*?<>|]+/g, "_")
    .trim()
    .slice(0, 120);
  return cleaned || fallback;
}

function bytesToBase64(bytes) {
  let binary = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

function base64ToBytes(b64) {
  const clean = String(b64 || "").replace(/^data:[^;]+;base64,/i, "").replace(/\s+/g, "");
  if (!clean || !/^[A-Za-z0-9+/=]+$/.test(clean)) return null;
  try {
    const binary = atob(clean);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

function decodeBase64Chunks(chunks) {
  const arrays = chunks.map((b64) => {
    const binary = atob(b64);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  });
  const total = arrays.reduce((sum, arr) => sum + arr.length, 0);
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const arr of arrays) {
    merged.set(arr, offset);
    offset += arr.length;
  }
  return merged;
}

export function generateTrackingCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  let suffix = "";
  for (const b of bytes) {
    suffix += TRACKING_ALPHABET[b % TRACKING_ALPHABET.length];
  }
  return `S1-${suffix}`;
}

function parseAttachmentInput(raw) {
  if (raw === null || raw === undefined) return { ok: true, attachment: null };
  if (typeof raw !== "object") {
    return { ok: false, error: "Adjunto inválido." };
  }
  const type = String(raw.type || "").toLowerCase().trim();
  if (!ALLOWED_ATTACHMENT_TYPES.has(type)) {
    return {
      ok: false,
      error: "Formato de archivo no permitido. Usa JPG, PNG, WEBP o PDF."
    };
  }
  const bytes = base64ToBytes(raw.dataBase64 || "");
  if (!bytes || bytes.length === 0) {
    return { ok: false, error: "No se pudo leer el archivo adjunto." };
  }
  if (bytes.length > MAX_ATTACHMENT_BYTES) {
    return {
      ok: false,
      error: "El archivo adjunto supera el máximo permitido de 2 MB."
    };
  }
  if (!matchesMagicBytes(bytes, type)) {
    return {
      ok: false,
      error: "El contenido del archivo no corresponde a una imagen (JPG/PNG/WEBP) ni a un PDF válido."
    };
  }
  const name = sanitizeFilename(raw.name, type === "application/pdf" ? "documento.pdf" : "imagen");
  return { ok: true, attachment: { name, type, bytes } };
}

async function saveAttachment(env, docKey, attachment) {
  if (env.DOCUMENTS && typeof env.DOCUMENTS.put === "function") {
    await env.DOCUMENTS.put(docKey, attachment.bytes, {
      httpMetadata: { contentType: attachment.type }
    });
    return;
  }
  if (!env.DB) throw new Error("Sin almacenamiento configurado");
  await env.DB.prepare("DELETE FROM document_chunks WHERE doc_key = ?").bind(docKey).run();
  await env.DB.prepare(
    `INSERT INTO documents (doc_key, content_type, byte_length, updated_at)
     VALUES (?, ?, ?, datetime('now'))
     ON CONFLICT(doc_key) DO UPDATE SET
       content_type = excluded.content_type,
       byte_length = excluded.byte_length,
       updated_at = datetime('now')`
  )
    .bind(docKey, attachment.type, attachment.bytes.length)
    .run();

  const totalChunks = Math.max(1, Math.ceil(attachment.bytes.length / CHUNK_RAW_BYTES));
  const statements = [];
  for (let i = 0; i < totalChunks; i += 1) {
    const slice = attachment.bytes.subarray(i * CHUNK_RAW_BYTES, (i + 1) * CHUNK_RAW_BYTES);
    statements.push(
      env.DB.prepare(
        "INSERT INTO document_chunks (doc_key, chunk_index, data_base64) VALUES (?, ?, ?)"
      ).bind(docKey, i, bytesToBase64(slice))
    );
  }
  if (typeof env.DB.batch === "function") {
    for (let i = 0; i < statements.length; i += 50) {
      await env.DB.batch(statements.slice(i, i + 50));
    }
  } else {
    for (const stmt of statements) {
      await stmt.run();
    }
  }
}

async function loadAttachment(env, docKey) {
  if (!docKey) return null;
  if (env.DOCUMENTS && typeof env.DOCUMENTS.get === "function") {
    const obj = await env.DOCUMENTS.get(docKey);
    if (obj) {
      return {
        body: obj.body,
        contentType: obj.httpMetadata?.contentType || "application/octet-stream"
      };
    }
  }
  if (!env.DB) return null;
  const meta = await env.DB.prepare(
    "SELECT doc_key, content_type, byte_length FROM documents WHERE doc_key = ?"
  )
    .bind(docKey)
    .first();
  if (!meta) return null;
  const rows = await env.DB.prepare(
    "SELECT data_base64 FROM document_chunks WHERE doc_key = ? ORDER BY chunk_index ASC"
  )
    .bind(docKey)
    .all();
  const base64List = (rows.results || []).map((r) => r.data_base64);
  if (!base64List.length) return null;
  return {
    body: decodeBase64Chunks(base64List),
    contentType: meta.content_type || "application/octet-stream"
  };
}

async function deleteAttachment(env, docKey) {
  if (!docKey) return;
  if (env.DOCUMENTS && typeof env.DOCUMENTS.delete === "function") {
    await env.DOCUMENTS.delete(docKey).catch(() => {});
  }
  if (env.DB) {
    await env.DB.prepare("DELETE FROM document_chunks WHERE doc_key = ?").bind(docKey).run().catch(() => {});
    await env.DB.prepare("DELETE FROM documents WHERE doc_key = ?").bind(docKey).run().catch(() => {});
  }
}

function serializeReportRow(row, options = {}) {
  const { includeAuthor = false } = options;
  const isAnonymous = row.is_anonymous === 1;
  return {
    id: row.id,
    trackingCode: row.tracking_code,
    type: row.type,
    category: row.category,
    subject: row.subject,
    description: row.description,
    isAnonymous,
    memberRut: includeAuthor && !isAnonymous ? row.member_rut || null : null,
    memberName: includeAuthor && !isAnonymous ? row.member_name || null : null,
    hasAttachment: Boolean(row.attachment_key),
    attachmentName: row.attachment_name || null,
    attachmentType: row.attachment_type || null,
    attachmentUrl: row.attachment_key ? `api/reports/${row.id}/attachment` : null,
    status: row.status,
    adminResponse: row.admin_response || "",
    respondedBy: row.responded_by || null,
    respondedAt: row.responded_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function serializeNewsRow(row) {
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    body: row.body,
    pinned: row.pinned === 1,
    isPublic: row.is_public === 1,
    hasAttachment: Boolean(row.attachment_key),
    attachmentName: row.attachment_name || null,
    attachmentType: row.attachment_type || null,
    attachmentUrl: row.attachment_key ? `api/news/${row.id}/attachment` : null,
    authorName: row.author_name,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

/* ===========================
 *  CANAL DE DENUNCIAS / SUGERENCIAS / MEJORAS
 * =========================== */

export async function handleMemberReportsRoute(request, env, member) {
  if (!env.DB) {
    return jsonNoStore({ error: "El canal requiere Cloudflare D1 configurado." }, 503);
  }

  if (request.method === "GET") {
    try {
      const result = await env.DB.prepare(
        `SELECT id, tracking_code, type, category, subject, description, is_anonymous,
                member_rut, member_name, attachment_key, attachment_name, attachment_type,
                status, admin_response, responded_by, responded_at, created_at, updated_at
         FROM reports
         WHERE member_rut = ?
         ORDER BY created_at DESC, id DESC
         LIMIT 100`
      )
        .bind(member.rut)
        .all();

      return jsonNoStore({
        reports: (result.results || []).map((row) =>
          serializeReportRow(row, { includeAuthor: true })
        )
      });
    } catch (error) {
      if (isMissingTableError(error)) {
        return jsonNoStore({
          reports: [],
          migrationRequired: true
        });
      }
      return jsonNoStore({ error: "No se pudieron cargar tus envíos." }, 500);
    }
  }

  if (request.method === "POST") {
    const parsedReq = await readJsonBodyWithLimit(request);
    if (!parsedReq.ok) {
      return jsonNoStore({ error: parsedReq.error }, parsedReq.status);
    }
    const body = parsedReq.body;

    const type = String(body?.type || "").trim().toLowerCase();
    const category = String(body?.category || "").trim().toLowerCase();
    const subject = String(body?.subject || "").replace(/\s+/g, " ").trim();
    const description = String(body?.description || "").trim();
    const isAnonymous = Boolean(body?.isAnonymous);

    if (!REPORT_TYPES.has(type)) {
      return jsonNoStore({ error: "Selecciona un tipo válido: denuncia, sugerencia o mejora." }, 400);
    }
    if (!REPORT_CATEGORIES.has(category)) {
      return jsonNoStore({ error: "Selecciona una categoría válida." }, 400);
    }
    if (subject.length < 3 || subject.length > 140) {
      return jsonNoStore({ error: "El asunto debe tener entre 3 y 140 caracteres." }, 400);
    }
    if (description.length < 10 || description.length > 3000) {
      return jsonNoStore({ error: "El detalle debe tener entre 10 y 3000 caracteres." }, 400);
    }

    const parsedAttachment = parseAttachmentInput(body?.attachment);
    if (!parsedAttachment.ok) {
      return jsonNoStore({ error: parsedAttachment.error }, 400);
    }

    let trackingCode = generateTrackingCode();
    const storedRut = isAnonymous ? null : member.rut;
    const storedName = isAnonymous ? null : member.fullName;

    let attachmentKey = null;
    let attachmentName = null;
    let attachmentType = null;

    try {
      if (parsedAttachment.attachment) {
        const ext = parsedAttachment.attachment.type.split("/")[1] || "bin";
        attachmentKey = `uploads/reports/${trackingCode.toLowerCase()}.${ext}`;
        attachmentName = parsedAttachment.attachment.name;
        attachmentType = parsedAttachment.attachment.type;
        await saveAttachment(env, attachmentKey, parsedAttachment.attachment);
      }

      let inserted = false;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          await env.DB.prepare(
            `INSERT INTO reports (
               tracking_code, type, category, subject, description, is_anonymous,
               member_rut, member_name, attachment_key, attachment_name, attachment_type
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
            .bind(
              trackingCode,
              type,
              category,
              subject,
              description,
              isAnonymous ? 1 : 0,
              storedRut,
              storedName,
              attachmentKey,
              attachmentName,
              attachmentType
            )
            .run();
          inserted = true;
          break;
        } catch (insertErr) {
          if (String(insertErr?.message || "").includes("UNIQUE") && attempt < 2) {
            trackingCode = generateTrackingCode();
            continue;
          }
          throw insertErr;
        }
      }
      if (!inserted) {
        throw new Error("No se pudo generar código único");
      }

      const created = await env.DB.prepare(
        `SELECT id, tracking_code, type, category, subject, description, is_anonymous,
                member_rut, member_name, attachment_key, attachment_name, attachment_type,
                status, admin_response, responded_by, responded_at, created_at, updated_at
         FROM reports
         WHERE tracking_code = ?`
      )
        .bind(trackingCode)
        .first();

      return jsonNoStore(
        {
          ok: true,
          report: created
            ? serializeReportRow(created, { includeAuthor: !isAnonymous })
            : {
                trackingCode,
                type,
                category,
                subject,
                description,
                isAnonymous,
                status: "recibido"
              }
        },
        201
      );
    } catch (error) {
      if (attachmentKey) {
        await deleteAttachment(env, attachmentKey);
      }
      if (isMissingTableError(error)) {
        return jsonNoStore(
          { error: "Falta aplicar la migración D1 (0004_reports_and_news.sql) para activar este canal." },
          503
        );
      }
      return jsonNoStore({ error: "No se pudo registrar el envío. Intenta nuevamente." }, 500);
    }
  }

  return new Response("Método no permitido", { status: 405 });
}

export async function handleTrackReportRoute(request, env) {
  if (request.method !== "GET") return new Response("Método no permitido", { status: 405 });
  if (!env.DB) {
    return jsonNoStore({ error: "Seguimiento no disponible sin D1." }, 503);
  }
  const rawCode = new URL(request.url).searchParams.get("code") || "";
  const code = rawCode.trim().toUpperCase();
  if (!/^S1-[A-Z0-9]{4,12}$/.test(code)) {
    return jsonNoStore({ error: "Ingresa un código de seguimiento válido (ej. S1-AB12CD)." }, 400);
  }

  try {
    const row = await env.DB.prepare(
      `SELECT id, tracking_code, type, category, subject, description, is_anonymous,
              attachment_key, attachment_name, attachment_type,
              status, admin_response, responded_by, responded_at, created_at, updated_at
       FROM reports
       WHERE tracking_code = ?`
    )
      .bind(code)
      .first();

    if (!row) {
      return jsonNoStore({ error: "No encontramos ningún registro con ese código de seguimiento." }, 404);
    }

    // Never expose memberRut / memberName on tracking lookup
    const serialized = serializeReportRow(row, { includeAuthor: false });
    if (serialized.attachmentUrl) {
      serialized.attachmentUrl = `${serialized.attachmentUrl}?code=${encodeURIComponent(code)}`;
    }
    return jsonNoStore({ report: serialized });
  } catch (error) {
    if (isMissingTableError(error)) {
      return jsonNoStore(
        { error: "Falta aplicar la migración D1 (0004_reports_and_news.sql)." },
        503
      );
    }
    return jsonNoStore({ error: "No se pudo consultar el código de seguimiento." }, 500);
  }
}

export async function handleReportAttachmentRoute(request, env, reportId, member) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Método no permitido", { status: 405 });
  }
  if (!env.DB) return new Response("No disponible", { status: 503 });
  const id = Number(reportId);
  if (!Number.isInteger(id) || id <= 0) return new Response("ID inválido", { status: 400 });

  const row = await env.DB.prepare(
    "SELECT id, tracking_code, member_rut, attachment_key, attachment_name, attachment_type FROM reports WHERE id = ?"
  )
    .bind(id)
    .first()
    .catch(() => null);

  if (!row || !row.attachment_key) {
    return new Response("Adjunto no encontrado", { status: 404 });
  }

  const codeParam = (new URL(request.url).searchParams.get("code") || "").trim().toUpperCase();
  const isOwner = Boolean(row.member_rut && row.member_rut === member.rut);
  const isAdmin = member.role === "admin";
  const hasMatchingCode = Boolean(codeParam && codeParam === row.tracking_code);

  if (!isAdmin && !isOwner && !hasMatchingCode) {
    return new Response("No autorizado", { status: 403 });
  }

  const file = await loadAttachment(env, row.attachment_key);
  if (!file) return new Response("Adjunto no encontrado", { status: 404 });

  const safeName = sanitizeFilename(row.attachment_name, "adjunto");
  return new Response(file.body, {
    headers: {
      "Content-Type": row.attachment_type || file.contentType,
      "Content-Disposition": `inline; filename="${safeName}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "SAMEORIGIN",
      "Content-Security-Policy": "default-src 'none'; sandbox"
    }
  });
}

export async function handleAdminReportsRoute(request, env, adminMember) {
  if (adminMember.role !== "admin") {
    return jsonNoStore(
      { error: "Solo la directiva administradora puede gestionar el canal de denuncias y sugerencias." },
      403
    );
  }
  if (!env.DB) {
    return jsonNoStore({ error: "Requiere Cloudflare D1." }, 503);
  }

  if (request.method === "GET") {
    const url = new URL(request.url);
    const typeFilter = (url.searchParams.get("type") || "").trim().toLowerCase();
    const statusFilter = (url.searchParams.get("status") || "").trim().toLowerCase();

    try {
      const result = await env.DB.prepare(
        `SELECT id, tracking_code, type, category, subject, description, is_anonymous,
                member_rut, member_name, attachment_key, attachment_name, attachment_type,
                status, admin_response, responded_by, responded_at, created_at, updated_at
         FROM reports
         ORDER BY created_at DESC, id DESC
         LIMIT 250`
      ).all();

      let rows = result.results || [];
      const summary = {
        total: rows.length,
        recibido: rows.filter((r) => r.status === "recibido").length,
        en_revision: rows.filter((r) => r.status === "en_revision").length,
        en_gestion: rows.filter((r) => r.status === "en_gestion").length,
        resuelto: rows.filter((r) => r.status === "resuelto").length,
        cerrado: rows.filter((r) => r.status === "cerrado").length,
        denuncias: rows.filter((r) => r.type === "denuncia").length,
        sugerencias: rows.filter((r) => r.type === "sugerencia").length,
        mejoras: rows.filter((r) => r.type === "mejora").length
      };

      if (REPORT_TYPES.has(typeFilter)) {
        rows = rows.filter((r) => r.type === typeFilter);
      }
      if (REPORT_STATUSES.has(statusFilter)) {
        rows = rows.filter((r) => r.status === statusFilter);
      }

      return jsonNoStore({
        summary,
        reports: rows.map((row) => serializeReportRow(row, { includeAuthor: true }))
      });
    } catch (error) {
      if (isMissingTableError(error)) {
        return jsonNoStore({
          summary: {
            total: 0,
            recibido: 0,
            en_revision: 0,
            en_gestion: 0,
            resuelto: 0,
            cerrado: 0,
            denuncias: 0,
            sugerencias: 0,
            mejoras: 0
          },
          reports: [],
          migrationRequired: true
        });
      }
      return jsonNoStore({ error: "No se pudo cargar la bandeja de casos." }, 500);
    }
  }

  if (request.method === "PATCH") {
    const parsedReq = await readJsonBodyWithLimit(request);
    if (!parsedReq.ok) {
      return jsonNoStore({ error: parsedReq.error }, parsedReq.status);
    }
    const body = parsedReq.body;
    const id = Number(body?.id);
    if (!Number.isInteger(id) || id <= 0) {
      return jsonNoStore({ error: "ID de caso inválido." }, 400);
    }

    const status = typeof body?.status === "string" ? body.status.trim().toLowerCase() : null;
    const hasResponse = typeof body?.adminResponse === "string";
    const adminResponse = hasResponse ? body.adminResponse.trim() : null;

    if (status && !REPORT_STATUSES.has(status)) {
      return jsonNoStore({ error: "Estado inválido." }, 400);
    }
    if (hasResponse && adminResponse.length > 3000) {
      return jsonNoStore({ error: "La respuesta no puede superar los 3000 caracteres." }, 400);
    }
    if (!status && !hasResponse) {
      return jsonNoStore({ error: "Indica un nuevo estado o una respuesta." }, 400);
    }

    try {
      const existing = await env.DB.prepare(
        "SELECT id, status, admin_response, responded_by, responded_at FROM reports WHERE id = ?"
      )
        .bind(id)
        .first();
      if (!existing) {
        return jsonNoStore({ error: "Caso no encontrado." }, 404);
      }

      const nextStatus = status || existing.status;
      const nextResponse = hasResponse ? adminResponse : existing.admin_response;
      const shouldStampResponse = hasResponse && adminResponse.length > 0;
      const nextRespondedBy = shouldStampResponse ? adminMember.fullName : existing.responded_by;
      const nextRespondedAt = shouldStampResponse
        ? new Date().toISOString()
        : existing.responded_at;

      await env.DB.prepare(
        `UPDATE reports
         SET status = ?, admin_response = ?, responded_by = ?, responded_at = ?, updated_at = datetime('now')
         WHERE id = ?`
      )
        .bind(nextStatus, nextResponse || null, nextRespondedBy || null, nextRespondedAt || null, id)
        .run();

      return jsonNoStore({ ok: true });
    } catch {
      return jsonNoStore({ error: "No se pudo actualizar el caso." }, 500);
    }
  }

  if (request.method === "DELETE") {
    let idRaw = new URL(request.url).searchParams.get("id");
    if (!idRaw) {
      try {
        const body = await request.json();
        idRaw = body?.id;
      } catch {
        idRaw = null;
      }
    }
    const id = Number(idRaw);
    if (!Number.isInteger(id) || id <= 0) {
      return jsonNoStore({ error: "ID inválido." }, 400);
    }

    try {
      const existing = await env.DB.prepare("SELECT id, attachment_key FROM reports WHERE id = ?")
        .bind(id)
        .first();
      if (!existing) {
        return jsonNoStore({ error: "Caso no encontrado." }, 404);
      }
      if (existing.attachment_key) {
        await deleteAttachment(env, existing.attachment_key);
      }
      await env.DB.prepare("DELETE FROM reports WHERE id = ?").bind(id).run();
      return jsonNoStore({ ok: true });
    } catch {
      return jsonNoStore({ error: "No se pudo eliminar el caso." }, 500);
    }
  }

  return new Response("Método no permitido", { status: 405 });
}

/* ===========================
 *  GESTOR DE NOTICIAS Y COMUNICADOS
 * =========================== */

export async function handlePublicNewsRoute(request, env) {
  if (request.method !== "GET") return new Response("Método no permitido", { status: 405 });
  if (!env.DB) return jsonNoStore({ news: [] });

  try {
    const result = await env.DB.prepare(
      `SELECT id, title, category, body, pinned, is_public,
              attachment_key, attachment_name, attachment_type,
              author_name, created_at, updated_at
       FROM news
       WHERE is_public = 1
       ORDER BY pinned DESC, created_at DESC, id DESC
       LIMIT 12`
    ).all();

    return Response.json(
      { news: (result.results || []).map(serializeNewsRow) },
      { headers: { "Cache-Control": "public, max-age=60" } }
    );
  } catch {
    return jsonNoStore({ news: [] });
  }
}

export async function handleMemberNewsRoute(request, env) {
  if (request.method !== "GET") return new Response("Método no permitido", { status: 405 });
  if (!env.DB) return jsonNoStore({ news: [] });

  try {
    const result = await env.DB.prepare(
      `SELECT id, title, category, body, pinned, is_public,
              attachment_key, attachment_name, attachment_type,
              author_name, created_at, updated_at
       FROM news
       ORDER BY pinned DESC, created_at DESC, id DESC
       LIMIT 100`
    ).all();

    return jsonNoStore({ news: (result.results || []).map(serializeNewsRow) });
  } catch (error) {
    if (isMissingTableError(error)) {
      return jsonNoStore({ news: [], migrationRequired: true });
    }
    return jsonNoStore({ error: "No se pudieron cargar las noticias." }, 500);
  }
}

export async function handleNewsAttachmentRoute(request, env, newsId, resolveMember) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Método no permitido", { status: 405 });
  }
  if (!env.DB) return new Response("No disponible", { status: 503 });
  const id = Number(newsId);
  if (!Number.isInteger(id) || id <= 0) return new Response("ID inválido", { status: 400 });

  const row = await env.DB.prepare(
    "SELECT id, is_public, attachment_key, attachment_name, attachment_type FROM news WHERE id = ?"
  )
    .bind(id)
    .first()
    .catch(() => null);

  if (!row || !row.attachment_key) {
    return new Response("Adjunto no encontrado", { status: 404 });
  }

  if (row.is_public !== 1) {
    const member = await resolveMember();
    if (!member) {
      return jsonNoStore(
        { error: "Debes iniciar sesión como socio acreditado para ver este adjunto." },
        401
      );
    }
  }

  const file = await loadAttachment(env, row.attachment_key);
  if (!file) return new Response("Adjunto no encontrado", { status: 404 });

  const safeName = sanitizeFilename(row.attachment_name, "adjunto");
  const isPdf = (row.attachment_type || file.contentType) === "application/pdf";
  return new Response(file.body, {
    headers: {
      "Content-Type": row.attachment_type || file.contentType,
      "Content-Disposition": `inline; filename="${safeName}"`,
      "Cache-Control": row.is_public === 1 ? "public, max-age=300" : "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "SAMEORIGIN",
      "Content-Security-Policy": isPdf ? "default-src 'none'; sandbox" : "default-src 'none'"
    }
  });
}

export async function handleAdminNewsRoute(request, env, adminMember) {
  if (adminMember.role !== "admin") {
    return jsonNoStore(
      { error: "Solo la directiva administradora puede publicar o editar noticias." },
      403
    );
  }
  if (!env.DB) {
    return jsonNoStore({ error: "Requiere Cloudflare D1." }, 503);
  }

  if (request.method === "POST") {
    const parsedReq = await readJsonBodyWithLimit(request);
    if (!parsedReq.ok) {
      return jsonNoStore({ error: parsedReq.error }, parsedReq.status);
    }
    const body = parsedReq.body;

    const title = String(body?.title || "").replace(/\s+/g, " ").trim();
    const category = String(body?.category || "comunicado").trim().toLowerCase();
    const content = String(body?.body || "").trim();
    const pinned = Boolean(body?.pinned);
    const isPublic = Boolean(body?.isPublic);

    if (title.length < 3 || title.length > 160) {
      return jsonNoStore({ error: "El título debe tener entre 3 y 160 caracteres." }, 400);
    }
    if (!NEWS_CATEGORIES.has(category)) {
      return jsonNoStore({ error: "Categoría de noticia inválida." }, 400);
    }
    if (content.length < 10 || content.length > 8000) {
      return jsonNoStore({ error: "El contenido debe tener entre 10 y 8000 caracteres." }, 400);
    }

    const parsedAttachment = parseAttachmentInput(body?.attachment);
    if (!parsedAttachment.ok) {
      return jsonNoStore({ error: parsedAttachment.error }, 400);
    }

    let attachmentKey = null;
    let attachmentName = null;
    let attachmentType = null;

    try {
      if (parsedAttachment.attachment) {
        const token = generateTrackingCode().toLowerCase();
        const ext = parsedAttachment.attachment.type.split("/")[1] || "bin";
        attachmentKey = `uploads/news/${token}.${ext}`;
        attachmentName = parsedAttachment.attachment.name;
        attachmentType = parsedAttachment.attachment.type;
        await saveAttachment(env, attachmentKey, parsedAttachment.attachment);
      }

      const insertRes = await env.DB.prepare(
        `INSERT INTO news (
           title, category, body, pinned, is_public,
           attachment_key, attachment_name, attachment_type, author_name
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          title,
          category,
          content,
          pinned ? 1 : 0,
          isPublic ? 1 : 0,
          attachmentKey,
          attachmentName,
          attachmentType,
          adminMember.fullName
        )
        .run();

      const newId = insertRes?.meta?.last_row_id;
      const created = newId
        ? await env.DB.prepare(
            `SELECT id, title, category, body, pinned, is_public,
                    attachment_key, attachment_name, attachment_type,
                    author_name, created_at, updated_at
             FROM news WHERE id = ?`
          )
            .bind(newId)
            .first()
        : null;

      return jsonNoStore(
        {
          ok: true,
          news: created
            ? serializeNewsRow(created)
            : {
                id: newId || 1,
                title,
                category,
                body: content,
                pinned,
                isPublic,
                hasAttachment: Boolean(attachmentKey),
                attachmentName,
                attachmentType,
                authorName: adminMember.fullName
              }
        },
        201
      );
    } catch (error) {
      if (attachmentKey) await deleteAttachment(env, attachmentKey);
      if (isMissingTableError(error)) {
        return jsonNoStore(
          { error: "Falta aplicar la migración D1 (0004_reports_and_news.sql) para publicar noticias." },
          503
        );
      }
      return jsonNoStore({ error: "No se pudo publicar la noticia." }, 500);
    }
  }

  if (request.method === "PATCH") {
    const parsedReq = await readJsonBodyWithLimit(request);
    if (!parsedReq.ok) {
      return jsonNoStore({ error: parsedReq.error }, parsedReq.status);
    }
    const body = parsedReq.body;

    const id = Number(body?.id);
    if (!Number.isInteger(id) || id <= 0) {
      return jsonNoStore({ error: "ID de noticia inválido." }, 400);
    }

    try {
      const existing = await env.DB.prepare(
        `SELECT id, title, category, body, pinned, is_public,
                attachment_key, attachment_name, attachment_type
         FROM news WHERE id = ?`
      )
        .bind(id)
        .first();

      if (!existing) {
        return jsonNoStore({ error: "Noticia no encontrada." }, 404);
      }

      const nextTitle =
        typeof body?.title === "string"
          ? body.title.replace(/\s+/g, " ").trim()
          : existing.title;
      const nextCategory =
        typeof body?.category === "string"
          ? body.category.trim().toLowerCase()
          : existing.category;
      const nextBody =
        typeof body?.body === "string" ? body.body.trim() : existing.body;
      const nextPinned =
        typeof body?.pinned === "boolean" ? (body.pinned ? 1 : 0) : existing.pinned;
      const nextPublic =
        typeof body?.isPublic === "boolean" ? (body.isPublic ? 1 : 0) : existing.is_public;

      if (nextTitle.length < 3 || nextTitle.length > 160) {
        return jsonNoStore({ error: "El título debe tener entre 3 y 160 caracteres." }, 400);
      }
      if (!NEWS_CATEGORIES.has(nextCategory)) {
        return jsonNoStore({ error: "Categoría de noticia inválida." }, 400);
      }
      if (nextBody.length < 10 || nextBody.length > 8000) {
        return jsonNoStore({ error: "El contenido debe tener entre 10 y 8000 caracteres." }, 400);
      }

      let attachmentKey = existing.attachment_key;
      let attachmentName = existing.attachment_name;
      let attachmentType = existing.attachment_type;

      if (body?.attachment) {
        const parsed = parseAttachmentInput(body.attachment);
        if (!parsed.ok) return jsonNoStore({ error: parsed.error }, 400);
        if (parsed.attachment) {
          if (existing.attachment_key) await deleteAttachment(env, existing.attachment_key);
          const token = generateTrackingCode().toLowerCase();
          const ext = parsed.attachment.type.split("/")[1] || "bin";
          attachmentKey = `uploads/news/${token}.${ext}`;
          attachmentName = parsed.attachment.name;
          attachmentType = parsed.attachment.type;
          await saveAttachment(env, attachmentKey, parsed.attachment);
        }
      } else if (body?.removeAttachment === true && existing.attachment_key) {
        await deleteAttachment(env, existing.attachment_key);
        attachmentKey = null;
        attachmentName = null;
        attachmentType = null;
      }

      await env.DB.prepare(
        `UPDATE news
         SET title = ?, category = ?, body = ?, pinned = ?, is_public = ?,
             attachment_key = ?, attachment_name = ?, attachment_type = ?,
             updated_at = datetime('now')
         WHERE id = ?`
      )
        .bind(
          nextTitle,
          nextCategory,
          nextBody,
          nextPinned,
          nextPublic,
          attachmentKey,
          attachmentName,
          attachmentType,
          id
        )
        .run();

      return jsonNoStore({ ok: true });
    } catch {
      return jsonNoStore({ error: "No se pudo actualizar la noticia." }, 500);
    }
  }

  if (request.method === "DELETE") {
    let idRaw = new URL(request.url).searchParams.get("id");
    if (!idRaw) {
      try {
        const body = await request.json();
        idRaw = body?.id;
      } catch {
        idRaw = null;
      }
    }
    const id = Number(idRaw);
    if (!Number.isInteger(id) || id <= 0) {
      return jsonNoStore({ error: "ID de noticia inválido." }, 400);
    }

    try {
      const existing = await env.DB.prepare("SELECT id, attachment_key FROM news WHERE id = ?")
        .bind(id)
        .first();
      if (!existing) {
        return jsonNoStore({ error: "Noticia no encontrada." }, 404);
      }
      if (existing.attachment_key) {
        await deleteAttachment(env, existing.attachment_key);
      }
      await env.DB.prepare("DELETE FROM news WHERE id = ?").bind(id).run();
      return jsonNoStore({ ok: true });
    } catch {
      return jsonNoStore({ error: "No se pudo eliminar la noticia." }, 500);
    }
  }

  return new Response("Método no permitido", { status: 405 });
}

/* ===========================
 *  INTEGRACIÓN AUTOMÁTICA DE NOTICIAS AL ASISTENTE IA
 * =========================== */

export async function loadNewsKnowledgeChunks(db) {
  if (!db) return [];
  try {
    const result = await db
      .prepare(
        `SELECT id, title, category, body, author_name, created_at
         FROM news
         ORDER BY pinned DESC, created_at DESC, id DESC
         LIMIT 25`
      )
      .all();

    return (result.results || [])
      .filter(
        (row) =>
          row &&
          typeof row.title === "string" &&
          row.title.trim() &&
          typeof row.body === "string" &&
          row.body.trim()
      )
      .map((row) => ({
        id: `news#${row.id}`,
        docId: "noticias-recientes",
        title: "Noticias y comunicados recientes",
        category: "comunicados",
        section: `${row.title} (${String(row.created_at || "").slice(0, 10)})`,
        page: null,
        portalSection: "comunicados",
        href: null,
        text: `Noticia oficial (${row.category}) publicada el ${String(row.created_at || "").slice(0, 10)} por ${row.author_name}: ${row.title}. ${row.body}`
      }));
  } catch {
    return [];
  }
}
