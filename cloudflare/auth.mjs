const SESSION_COOKIE = "sg_session";
const PBKDF2_ITERATIONS = 100000;
const encoder = new TextEncoder();

export function normalizeEmployeeCode(raw) {
  if (typeof raw !== "string") return "";
  return raw.trim().toLowerCase().replace(/\s+/g, "");
}

export function isValidEmployeeCode(raw) {
  const code = normalizeEmployeeCode(raw);
  return /^[a-z0-9_-]{3,24}$/.test(code);
}

export function normalizeFullName(fullName, firstName = "", lastName = "") {
  const combined =
    typeof firstName === "string" && firstName.trim() && typeof lastName === "string" && lastName.trim()
      ? `${firstName.trim()} ${lastName.trim()}`
      : typeof fullName === "string"
        ? fullName.trim()
        : "";
  return combined.replace(/\s+/g, " ").trim();
}

export function isValidFullName(name) {
  if (!name || name.length > 120) return false;
  const parts = name.split(" ").filter((part) => part.length >= 2);
  return parts.length >= 2;
}

export function normalizeRut(raw) {
  if (typeof raw !== "string") return "";
  const cleaned = raw.trim().toLowerCase().replace(/[^0-9k]/g, "");
  if (cleaned.length < 2 || cleaned.length > 10) return "";
  const body = cleaned.slice(0, -1).replace(/^0+/, "");
  const dv = cleaned.slice(-1);
  if (!body || !/^\d+$/.test(body)) return "";
  return `${body}-${dv}`;
}

export function isValidRut(raw) {
  const normalized = normalizeRut(raw);
  if (!normalized) return false;
  const [body, dv] = normalized.split("-");
  if (body.length < 6 || body.length > 9) return false;
  let sum = 0;
  let multiplier = 2;
  for (let i = body.length - 1; i >= 0; i -= 1) {
    sum += Number(body[i]) * multiplier;
    multiplier = multiplier === 7 ? 2 : multiplier + 1;
  }
  const remainder = 11 - (sum % 11);
  const expected = remainder === 11 ? "0" : remainder === 10 ? "k" : String(remainder);
  return dv === expected;
}

function bytesToHex(bytes) {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex) {
  if (typeof hex !== "string" || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function timingSafeEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function derivePbkdf2(password, saltBytes, iterations) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, [
    "deriveBits"
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: saltBytes, iterations },
    key,
    256
  );
  return new Uint8Array(bits);
}

export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const derived = await derivePbkdf2(password, salt, PBKDF2_ITERATIONS);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(derived)}`;
}

export async function verifyPassword(password, storedHash) {
  if (typeof password !== "string" || typeof storedHash !== "string") return false;
  const parts = storedHash.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;
  const iterations = Number(parts[1]);
  const salt = hexToBytes(parts[2]);
  const expected = hexToBytes(parts[3]);
  if (!Number.isInteger(iterations) || iterations < 10000 || iterations > 300000 || !salt || !expected) {
    return false;
  }
  const actual = await derivePbkdf2(password, salt, iterations);
  return timingSafeEqual(actual, expected);
}

export async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return bytesToHex(new Uint8Array(digest));
}

export function generateSessionToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return bytesToHex(bytes);
}

export function readSessionCookie(request) {
  const cookieHeader = request.headers.get("Cookie") || "";
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const name = part.slice(0, idx).trim();
    if (name === SESSION_COOKIE) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return "";
}

export function buildSessionCookie(token, request, maxAgeSeconds) {
  const isHttps = new URL(request.url).protocol === "https:";
  const attrs = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSeconds}`
  ];
  if (isHttps) attrs.push("Secure");
  return attrs.join("; ");
}

export function buildClearSessionCookie(request) {
  const isHttps = new URL(request.url).protocol === "https:";
  const attrs = [
    `${SESSION_COOKIE}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0"
  ];
  if (isHttps) attrs.push("Secure");
  return attrs.join("; ");
}

export async function createSession(db, rut, remember = false) {
  const maxAgeSeconds = remember ? 60 * 60 * 24 * 30 : 60 * 60 * 24 * 7;
  const token = generateSessionToken();
  const tokenHash = await sha256Hex(token);
  const expiresAt = new Date(Date.now() + maxAgeSeconds * 1000).toISOString();

  const nowIso = new Date().toISOString();
  await db.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(nowIso).run().catch(() => {});

  await db
    .prepare("INSERT INTO sessions (token_hash, rut, expires_at) VALUES (?, ?, ?)")
    .bind(tokenHash, rut, expiresAt)
    .run();

  return { token, maxAgeSeconds, expiresAt };
}

export async function getAuthenticatedMember(request, env) {
  if (!env.DB) return null;
  const token = readSessionCookie(request);
  if (!token) return null;
  const tokenHash = await sha256Hex(token);
  const nowIso = new Date().toISOString();
  const row = await env.DB.prepare(
    `SELECT m.rut, m.full_name, m.role, m.active, s.expires_at
     FROM sessions s
     JOIN members m ON m.rut = s.rut
     WHERE s.token_hash = ?`
  )
    .bind(tokenHash)
    .first();

  if (!row || row.active !== 1 || row.expires_at <= nowIso) {
    if (row) {
      await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run();
    }
    return null;
  }

  return {
    rut: row.rut,
    fullName: row.full_name,
    role: row.role
  };
}

export async function deleteSessionFromRequest(request, env) {
  if (!env.DB) return;
  const token = readSessionCookie(request);
  if (!token) return;
  const tokenHash = await sha256Hex(token);
  await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run();
}

export async function handleAuthRoute(request, env) {
  const path = new URL(request.url).pathname;

  if (!env.DB) {
    return Response.json(
      { error: "Autenticación no configurada: falta vincular Cloudflare D1 (DB)." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (path === "/api/auth/me") {
    if (request.method !== "GET") return new Response("Método no permitido", { status: 405 });
    const member = await getAuthenticatedMember(request, env);
    return Response.json(
      member ? { authenticated: true, member } : { authenticated: false },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  if (path === "/api/auth/logout") {
    if (request.method !== "POST") return new Response("Método no permitido", { status: 405 });
    await deleteSessionFromRequest(request, env);
    return Response.json(
      { ok: true },
      {
        headers: {
          "Cache-Control": "no-store",
          "Set-Cookie": buildClearSessionCookie(request)
        }
      }
    );
  }

  if (path === "/api/auth/login") {
    if (request.method !== "POST") return new Response("Método no permitido", { status: 405 });
    let body;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: "Solicitud inválida." }, { status: 400 });
    }
    const rut = normalizeRut(body?.rut || "");
    const password = typeof body?.password === "string" ? body.password : "";
    const remember = Boolean(body?.remember);

    if (!isValidRut(rut) || !password || password.length > 128) {
      return Response.json({ error: "Ingresa un RUT chileno válido y tu contraseña." }, { status: 400 });
    }

    const member = await env.DB.prepare(
      "SELECT rut, full_name, role, active, password_hash FROM members WHERE rut = ?"
    )
      .bind(rut)
      .first();

    if (!member || member.active !== 1) {
      return Response.json(
        { error: "RUT o contraseña incorrectos, o socio no habilitado." },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (!member.password_hash) {
      return Response.json(
        {
          code: "ACTIVATION_REQUIRED",
          error: "Tu RUT está habilitado. Selecciona 'Activar cuenta' para crear tu contraseña por primera vez."
        },
        { status: 409, headers: { "Cache-Control": "no-store" } }
      );
    }

    const valid = await verifyPassword(password, member.password_hash);
    if (!valid) {
      return Response.json(
        { error: "RUT o contraseña incorrectos, o socio no habilitado." },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
    }

    const session = await createSession(env.DB, member.rut, remember);
    return Response.json(
      {
        member: {
          rut: member.rut,
          fullName: member.full_name,
          role: member.role
        }
      },
      {
        headers: {
          "Cache-Control": "no-store",
          "Set-Cookie": buildSessionCookie(session.token, request, session.maxAgeSeconds)
        }
      }
    );
  }

  if (path === "/api/auth/activate") {
    if (request.method !== "POST") return new Response("Método no permitido", { status: 405 });
    let body;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: "Solicitud inválida." }, { status: 400 });
    }

    const rut = normalizeRut(body?.rut || "");
    const employeeCode = normalizeEmployeeCode(body?.employeeCode || "");
    const password = typeof body?.password === "string" ? body.password : "";
    const confirmPassword = typeof body?.confirmPassword === "string" ? body.confirmPassword : "";
    const remember = Boolean(body?.remember);

    if (!isValidRut(rut)) {
      return Response.json({ error: "Ingresa un RUT chileno válido (ej. 12.345.678-9)." }, { status: 400 });
    }
    if (!isValidEmployeeCode(employeeCode)) {
      return Response.json(
        { error: "Ingresa tu código interno GY válido (ej. ac12345)." },
        { status: 400 }
      );
    }
    if (password.length < 6 || password.length > 128) {
      return Response.json(
        { error: "La contraseña debe tener entre 6 y 128 caracteres." },
        { status: 400 }
      );
    }
    if (password !== confirmPassword) {
      return Response.json({ error: "Las contraseñas no coinciden." }, { status: 400 });
    }

    const member = await env.DB.prepare(
      "SELECT rut, employee_code, full_name, role, active, password_hash FROM members WHERE rut = ?"
    )
      .bind(rut)
      .first();

    if (!member || member.active !== 1) {
      return Response.json(
        { error: "Tu RUT no figura como socio habilitado. Contacta a la directiva." },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      );
    }

    const storedCode = normalizeEmployeeCode(member.employee_code || "");
    if (!storedCode || storedCode !== employeeCode) {
      return Response.json(
        { error: "El código interno GY no coincide con tu RUT registrado. Verifica tus datos o contacta a la directiva." },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (member.password_hash) {
      return Response.json(
        {
          error:
            "Esta cuenta ya fue activada. Inicia sesión con tu contraseña o solicita un reseteo a la directiva."
        },
        { status: 409, headers: { "Cache-Control": "no-store" } }
      );
    }

    const hash = await hashPassword(password);
    await env.DB.prepare(
      "UPDATE members SET password_hash = ?, updated_at = datetime('now') WHERE rut = ?"
    )
      .bind(hash, member.rut)
      .run();

    const session = await createSession(env.DB, member.rut, remember);
    return Response.json(
      {
        member: {
          rut: member.rut,
          fullName: member.full_name,
          role: member.role
        }
      },
      {
        headers: {
          "Cache-Control": "no-store",
          "Set-Cookie": buildSessionCookie(session.token, request, session.maxAgeSeconds)
        }
      }
    );
  }

  if (path === "/api/auth/change-password") {
    if (request.method !== "POST") return new Response("Método no permitido", { status: 405 });
    const member = await getAuthenticatedMember(request, env);
    if (!member) {
      return Response.json(
        { error: "Debes iniciar sesión para cambiar tu contraseña." },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
    }
    let body;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: "Solicitud inválida." }, { status: 400 });
    }
    const currentPassword = typeof body?.currentPassword === "string" ? body.currentPassword : "";
    const newPassword = typeof body?.newPassword === "string" ? body.newPassword : "";
    const confirmPassword = typeof body?.confirmPassword === "string" ? body.confirmPassword : "";

    if (!currentPassword || newPassword.length < 6 || newPassword.length > 128) {
      return Response.json(
        { error: "La nueva contraseña debe tener entre 6 y 128 caracteres." },
        { status: 400 }
      );
    }
    if (newPassword !== confirmPassword) {
      return Response.json({ error: "Las contraseñas nuevas no coinciden." }, { status: 400 });
    }

    const row = await env.DB.prepare("SELECT password_hash FROM members WHERE rut = ?")
      .bind(member.rut)
      .first();
    if (!row?.password_hash || !(await verifyPassword(currentPassword, row.password_hash))) {
      return Response.json(
        { error: "La contraseña actual no es correcta." },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
    }

    const nextHash = await hashPassword(newPassword);
    await env.DB.prepare(
      "UPDATE members SET password_hash = ?, updated_at = datetime('now') WHERE rut = ?"
    )
      .bind(nextHash, member.rut)
      .run();

    // Revoke any other active sessions for this member while keeping current session valid
    const currentToken = readSessionCookie(request);
    if (currentToken) {
      const currentTokenHash = await sha256Hex(currentToken);
      await env.DB.prepare("DELETE FROM sessions WHERE rut = ? AND token_hash != ?")
        .bind(member.rut, currentTokenHash)
        .run()
        .catch(() => {});
    }

    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  }

  return new Response("No encontrado", { status: 404 });
}

export async function handleAdminMembersRoute(request, env, adminMember) {
  if (adminMember.role !== "admin") {
    return Response.json(
      { error: "Solo la directiva administradora puede gestionar socios." },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (request.method === "GET") {
    const result = await env.DB.prepare(
      `SELECT rut, employee_code, full_name, role, active, (password_hash IS NOT NULL) AS activated, created_at
       FROM members
       ORDER BY role DESC, full_name ASC`
    ).all();
    return Response.json(
      {
        members: (result.results || []).map((row) => ({
          rut: row.rut,
          employeeCode: row.employee_code || "",
          fullName: row.full_name,
          role: row.role,
          active: row.active === 1,
          activated: Boolean(row.activated),
          createdAt: row.created_at
        }))
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  if (request.method === "POST") {
    let body;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: "Solicitud inválida." }, { status: 400 });
    }

    const isBulk = Array.isArray(body?.members);
    const entries = isBulk
      ? body.members
      : [
          {
            rut: body?.rut,
            employeeCode: body?.employeeCode,
            firstName: body?.firstName,
            lastName: body?.lastName,
            fullName: body?.fullName,
            role: body?.role
          }
        ];

    if (!entries.length || entries.length > 2000) {
      return Response.json({ error: "Envía entre 1 y 2000 socios por carga." }, { status: 400 });
    }

    const statements = [];
    const invalid = [];

    for (const item of entries) {
      const rut = normalizeRut(item?.rut || "");
      const employeeCode = normalizeEmployeeCode(item?.employeeCode || "");
      const fullName = normalizeFullName(item?.fullName, item?.firstName, item?.lastName);
      const role = item?.role === "admin" ? "admin" : "socio";
      if (!isValidRut(rut) || !isValidEmployeeCode(employeeCode) || !isValidFullName(fullName)) {
        invalid.push(item?.rut || "(vacío)");
        continue;
      }
      const roleUpdateExpr = isBulk
        ? "CASE WHEN members.role = 'admin' THEN 'admin' ELSE excluded.role END"
        : "excluded.role";
      statements.push(
        env.DB.prepare(
          `INSERT INTO members (rut, employee_code, full_name, role, active)
           VALUES (?, ?, ?, ?, 1)
           ON CONFLICT(rut) DO UPDATE SET
             employee_code = excluded.employee_code,
             full_name = excluded.full_name,
             role = ${roleUpdateExpr},
             active = 1,
             updated_at = datetime('now')`
        ).bind(rut, employeeCode, fullName, role)
      );
    }

    if (!statements.length && invalid.length) {
      return Response.json(
        {
          error: `Revisa RUT, código GY y nombre y apellido en: ${invalid.slice(0, 5).join(", ")}`
        },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    let added = 0;
    try {
      if (typeof env.DB.batch === "function") {
        for (let i = 0; i < statements.length; i += 100) {
          await env.DB.batch(statements.slice(i, i + 100));
          added += Math.min(100, statements.length - i);
        }
      } else {
        for (const stmt of statements) {
          await stmt.run();
          added += 1;
        }
      }
    } catch (error) {
      const msg = String(error?.message || "");
      if (msg.includes("UNIQUE") && msg.includes("employee_code")) {
        return Response.json(
          { error: "Ese código interno GY ya está asignado a otro RUT registrado." },
          { status: 409, headers: { "Cache-Control": "no-store" } }
        );
      }
      return Response.json(
        { error: "No se pudo guardar en la base de datos. Revisa si hay códigos internos repetidos." },
        { status: 500, headers: { "Cache-Control": "no-store" } }
      );
    }

    return Response.json(
      { ok: true, added, invalid },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  if (request.method === "PATCH") {
    let body;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: "Solicitud inválida." }, { status: 400 });
    }

    const rut = normalizeRut(body?.rut || "");
    if (!isValidRut(rut)) {
      return Response.json({ error: "RUT inválido." }, { status: 400 });
    }

    if (rut === adminMember.rut && body?.active === false) {
      return Response.json(
        { error: "No puedes desactivar tu propia cuenta administradora." },
        { status: 400 }
      );
    }

    const existing = await env.DB.prepare("SELECT rut FROM members WHERE rut = ?").bind(rut).first();
    if (!existing) {
      return Response.json({ error: "Socio no encontrado." }, { status: 404 });
    }

    if (typeof body?.active === "boolean") {
      await env.DB.prepare(
        "UPDATE members SET active = ?, updated_at = datetime('now') WHERE rut = ?"
      )
        .bind(body.active ? 1 : 0, rut)
        .run();
      if (!body.active) {
        await env.DB.prepare("DELETE FROM sessions WHERE rut = ?").bind(rut).run();
      }
    }

    if (body?.resetPassword === true) {
      await env.DB.prepare(
        "UPDATE members SET password_hash = NULL, updated_at = datetime('now') WHERE rut = ?"
      )
        .bind(rut)
        .run();
      await env.DB.prepare("DELETE FROM sessions WHERE rut = ?").bind(rut).run();
    }

    if (typeof body?.fullName === "string" || (typeof body?.firstName === "string" && typeof body?.lastName === "string")) {
      const nextName = normalizeFullName(body?.fullName, body?.firstName, body?.lastName);
      if (!isValidFullName(nextName)) {
        return Response.json({ error: "Ingresa nombre y apellido válidos." }, { status: 400 });
      }
      await env.DB.prepare(
        "UPDATE members SET full_name = ?, updated_at = datetime('now') WHERE rut = ?"
      )
        .bind(nextName, rut)
        .run();
    }

    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  }

  if (request.method === "DELETE") {
    let rutRaw = new URL(request.url).searchParams.get("rut") || "";
    if (!rutRaw) {
      try {
        const body = await request.json();
        rutRaw = body?.rut || "";
      } catch {
        rutRaw = "";
      }
    }
    const rut = normalizeRut(rutRaw);
    if (!isValidRut(rut)) {
      return Response.json({ error: "RUT inválido." }, { status: 400 });
    }
    if (rut === adminMember.rut) {
      return Response.json(
        { error: "No puedes eliminar tu propia cuenta administradora." },
        { status: 400 }
      );
    }
    const existing = await env.DB.prepare("SELECT rut FROM members WHERE rut = ?").bind(rut).first();
    if (!existing) {
      return Response.json({ error: "Socio no encontrado." }, { status: 404 });
    }
    await env.DB.prepare("DELETE FROM sessions WHERE rut = ?").bind(rut).run();
    await env.DB.prepare("DELETE FROM members WHERE rut = ?").bind(rut).run();
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  }

  return new Response("Método no permitido", { status: 405 });
}
