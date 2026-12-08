import test from "node:test";
import assert from "node:assert/strict";
import { hashPassword, isValidRut, normalizeRut, verifyPassword } from "./auth.mjs";
import worker, {
  generateAnswer,
  handleAuthenticatedChat,
  retrieve,
  summarizeKnowledge
} from "./worker.mjs";
import demoWorker from "./demo-worker.mjs";
import { KNOWLEDGE_INDEX } from "./knowledge-bundle.mjs";

const legacyPages = [
  { n: 1, text: "La empresa entrega un préstamo escolar de $250.000 por hijo." },
  { n: 2, text: "Se establece un aguinaldo de navidad para los trabajadores." }
];

const multiDocKnowledge = {
  version: 2,
  updatedAt: "2026-12-04T00:00:00.000Z",
  documents: [
    { docId: "directiva", title: "Directiva y contactos", category: "directiva", portalSection: "contactos", chunks: 1 },
    { docId: "beneficios", title: "Beneficios y convenios", category: "beneficios", portalSection: "beneficios", chunks: 1 },
    { docId: "contrato", title: "Contrato Colectivo", category: "contrato", portalSection: "asistente", chunks: 1 }
  ],
  chunks: [
    {
      id: "directiva#1",
      docId: "directiva",
      title: "Directiva y contactos",
      category: "directiva",
      section: "Canales oficiales",
      page: null,
      portalSection: "contactos",
      href: null,
      text: "Para apoyo gremial escribe a sindicatogy@gmail.com."
    },
    {
      id: "beneficios#1",
      docId: "beneficios",
      title: "Beneficios y convenios",
      category: "beneficios",
      section: "Convenios de salud",
      page: null,
      portalSection: "beneficios",
      href: null,
      text: "Los socios acreditados cuentan con convenios médicos, dentales y ópticos coordinados por Bienestar."
    },
    {
      id: "contrato#p12",
      docId: "contrato",
      title: "Contrato Colectivo",
      category: "contrato",
      section: "Página 12",
      page: 12,
      portalSection: "asistente",
      href: "assets/contrato.pdf#page=12",
      text: "El bono de escolaridad requiere certificado de alumno regular vigente."
    }
  ]
};

test("recupera la página relevante y conserva el tema en una repregunta (formato legado)", () => {
  assert.equal(retrieve(legacyPages, "¿Cuánto es el préstamo escolar?", [])[0].n, 1);
  assert.equal(retrieve(legacyPages, "¿Y cuándo se paga?", [{ question: "préstamo escolar" }])[0].n, 1);
  assert.deepEqual(retrieve(legacyPages, "unicornios intergalácticos", []), []);
});

test("envía el contexto al modelo y conserva sus referencias (formato legado)", async () => {
  const ai = {
    async run(model, payload) {
      assert.match(model, /@cf\/meta\//);
      assert.match(payload.messages.at(-1).content, /\[Página 1\]/);
      return { response: "El préstamo es de $250.000 [p. 1]." };
    }
  };
  assert.deepEqual(await generateAnswer(ai, legacyPages, "préstamo escolar", []), {
    answer: "El préstamo es de $250.000 [p. 1].",
    pages: [1]
  });
});

test("rechaza páginas no entregadas al modelo (formato legado)", async () => {
  const result = await generateAnswer(
    { run: async () => ({ response: "Inventado [p. 99]" }) },
    legacyPages,
    "préstamo escolar",
    []
  );
  assert.match(result.answer, /No pude verificar/);
  assert.ok(!result.pages.includes(99));
});

test("recupera fuentes multi-documento y respeta filtro por categoría", () => {
  const directivaHits = retrieve(multiDocKnowledge, "¿Cuál es el correo de la directiva?", []);
  assert.equal(directivaHits[0].docId, "directiva");

  const filtered = retrieve(multiDocKnowledge, "convenios de salud", [], { category: "directiva" });
  assert.deepEqual(filtered, []);

  const beneficiosHits = retrieve(multiDocKnowledge, "convenios dentales", [], { category: "beneficios" });
  assert.equal(beneficiosHits[0].docId, "beneficios");
});

test("genera respuesta multi-documento con citas [ref N] verificadas", async () => {
  const ai = {
    async run(_model, payload) {
      assert.match(payload.messages.at(-1).content, /\[Fuente 1 \| Contrato Colectivo/);
      return { response: "Se exige certificado de alumno regular vigente [ref 1]." };
    }
  };
  const result = await generateAnswer(ai, multiDocKnowledge, "bono de escolaridad", [], {
    category: "contrato"
  });
  assert.equal(result.answer, "Se exige certificado de alumno regular vigente [ref 1].");
  assert.deepEqual(result.pages, [12]);
  assert.equal(result.sources.length, 1);
  assert.equal(result.sources[0].href, "assets/contrato.pdf#page=12");
  assert.ok(Array.isArray(result.followups) && result.followups.length >= 1);
});

test("rechaza referencias [ref N] inexistentes en modo multi-documento", async () => {
  const result = await generateAnswer(
    { run: async () => ({ response: "Dato inventado [ref 9]." }) },
    multiDocKnowledge,
    "correo directiva",
    []
  );
  assert.match(result.answer, /No pude verificar/);
  assert.ok(result.sources.every((source) => source.ref !== 9));
});

test("resume la base de conocimiento con documentos y categorías", () => {
  const summary = summarizeKnowledge(KNOWLEDGE_INDEX);
  assert.ok(summary.totalDocuments >= 6);
  assert.ok(summary.totalChunks >= 10);
  assert.ok(summary.categories.includes("directiva"));
  assert.ok(summary.categories.includes("beneficios"));
});

test("encuentra información general real del sindicato", () => {
  const legal = retrieve(KNOWLEDGE_INDEX, "¿Tienen abogados o asesoría legal penal y de familia?", []);
  assert.ok(legal.length > 0);
  assert.match(legal[0].text, /Derecho Penal/i);

  const taller = retrieve(KNOWLEDGE_INDEX, "¿Qué descuento hay en el taller mecánico Servitruck?", []);
  assert.ok(taller.length > 0);
  assert.match(taller[0].text, /25%/);

  const directiva = retrieve(KNOWLEDGE_INDEX, "¿Quiénes componen la directiva, tesorero y directores?", []);
  assert.ok(directiva.length > 0);
  assert.match(directiva[0].text, /Juan Carlos Lorca Candia/);
  assert.match(directiva[0].text, /Claudio Antonio Segovia/);
  assert.match(directiva[0].text, /Wladimir Alejandro Bustos/);
  assert.match(directiva[0].text, /Manuel Huerta/);
  assert.match(directiva[0].text, /Carlos Silva/);
});

test("bloquea API, conocimiento y documentos hasta conectar autenticación real", async () => {
  const env = { ASSETS: { fetch: () => new Response("public") } };
  for (const path of [
    "/api/chat",
    "/api/knowledge",
    "/assets/contrato-colectivo-2025-2028.pdf",
    "/api/documents/turnos"
  ]) {
    const response = await worker.fetch(new Request(`https://example.test${path}`), env);
    assert.equal(response.status, 503);
  }
  assert.equal((await worker.fetch(new Request("https://example.test/"), env)).status, 200);
});

test("exige token Bearer válido cuando Supabase está configurado", async () => {
  const env = {
    SUPABASE_URL: "https://demo.supabase.co",
    SUPABASE_ANON_KEY: "anon-key",
    DOCUMENTS: {
      get: async (key) => (key === "knowledge-index.json" ? { json: async () => multiDocKnowledge } : null)
    },
    AI: { run: async () => ({ response: "Escribe a sindicatogy@gmail.com [ref 1]." }) }
  };

  const unauthorized = await worker.fetch(new Request("https://example.test/api/knowledge"), env);
  assert.equal(unauthorized.status, 401);

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    assert.equal(url, "https://demo.supabase.co/auth/v1/user");
    assert.equal(init.headers.Authorization, "Bearer token-valido");
    return new Response(JSON.stringify({ id: "user-1" }), { status: 200 });
  };

  try {
    const okKnowledge = await worker.fetch(
      new Request("https://example.test/api/knowledge", {
        headers: { Authorization: "Bearer token-valido" }
      }),
      env
    );
    assert.equal(okKnowledge.status, 200);
    const summary = await okKnowledge.json();
    assert.equal(summary.totalDocuments, 3);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("procesa una consulta autenticada usando índice multi-documento y fallback legado", async () => {
  const envMulti = {
    DOCUMENTS: {
      get: async (key) => (key === "knowledge-index.json" ? { json: async () => multiDocKnowledge } : null)
    },
    AI: { run: async () => ({ response: "Contacto oficial: sindicatogy@gmail.com [ref 1]." }) }
  };
  const resMulti = await handleAuthenticatedChat(
    new Request("https://example.test/api/chat", {
      method: "POST",
      body: JSON.stringify({ question: "correo de la directiva", history: [], category: "all" })
    }),
    envMulti
  );
  assert.equal(resMulti.status, 200);
  const bodyMulti = await resMulti.json();
  assert.equal(bodyMulti.sources[0].docId, "directiva");

  const envLegacy = {
    DOCUMENTS: {
      get: async (key) => (key === "contrato-texto.json" ? { json: async () => legacyPages } : null)
    },
    AI: { run: async () => ({ response: "El préstamo es reembolsable [p. 1]." }) }
  };
  const resLegacy = await handleAuthenticatedChat(
    new Request("https://example.test/api/chat", {
      method: "POST",
      body: JSON.stringify({ question: "préstamo escolar", history: [] })
    }),
    envLegacy
  );
  assert.equal(resLegacy.status, 200);
  assert.deepEqual((await resLegacy.json()).pages, [1]);
});

test("el worker local consulta la base editable sin leer R2 privado ni enlazar PDFs", async () => {
  const env = {
    DOCUMENTS: {
      get: () => {
        throw new Error("No debe leer documentos privados");
      }
    },
    AI: {
      run: async (_model, payload) => {
        assert.match(payload.messages.at(-1).content, /FUENTES DEL SINDICATO/);
        return { response: "Puedes escribir a sindicatogy@gmail.com [ref 1]." };
      }
    }
  };

  const knowledgeRes = await demoWorker.fetch(new Request("http://localhost/api/knowledge"), env);
  assert.equal(knowledgeRes.status, 200);
  const knowledgeData = await knowledgeRes.json();
  assert.ok(knowledgeData.totalDocuments >= 6);

  const chatRes = await demoWorker.fetch(
    new Request("http://localhost/api/chat", {
      method: "POST",
      body: JSON.stringify({ question: "¿Cómo contacto a la directiva?", history: [], category: "directiva" })
    }),
    env
  );
  const result = await chatRes.json();
  assert.equal(chatRes.status, 200);
  assert.equal(result.mode, "local-knowledge");
  assert.deepEqual(result.pages, []);
  assert.ok(result.sources.length >= 1);
  assert.ok(result.sources.every((source) => source.href === null));
});

test("rechaza consultas y categorías inválidas antes de llamar a la IA", async () => {
  const failingAi = {
    AI: {
      run: () => {
        throw new Error("No debe invocar IA");
      }
    }
  };
  const emptyQuestion = await demoWorker.fetch(
    new Request("http://localhost/api/chat", {
      method: "POST",
      body: JSON.stringify({ question: "", history: [] })
    }),
    failingAi
  );
  assert.equal(emptyQuestion.status, 400);

  const badCategory = await demoWorker.fetch(
    new Request("http://localhost/api/chat", {
      method: "POST",
      body: JSON.stringify({ question: "beneficios", history: [], category: "invalida" })
    }),
    failingAi
  );
  assert.equal(badCategory.status, 400);
});

function createMockD1() {
  const members = new Map();
  const sessions = new Map();

  return {
    members,
    sessions,
    prepare(sql) {
      return {
        bind(...params) {
          return {
            async first() {
              if (sql.includes("FROM sessions s") && sql.includes("JOIN members m")) {
                const session = sessions.get(params[0]);
                if (!session) return null;
                const member = members.get(session.rut);
                if (!member) return null;
                return { ...member, expires_at: session.expires_at };
              }
              if (sql.includes("FROM members WHERE rut = ?")) {
                return members.get(params[0]) || null;
              }
              return null;
            },
            async run() {
              if (sql.startsWith("INSERT INTO sessions")) {
                sessions.set(params[0], { token_hash: params[0], rut: params[1], expires_at: params[2] });
              } else if (sql.startsWith("DELETE FROM sessions WHERE token_hash = ?")) {
                sessions.delete(params[0]);
              } else if (sql.startsWith("DELETE FROM sessions WHERE rut = ? AND token_hash != ?")) {
                for (const [k, v] of sessions.entries()) {
                  if (v.rut === params[0] && k !== params[1]) sessions.delete(k);
                }
              } else if (sql.startsWith("DELETE FROM sessions WHERE rut = ?")) {
                for (const [k, v] of sessions.entries()) {
                  if (v.rut === params[0]) sessions.delete(k);
                }
              } else if (sql.startsWith("DELETE FROM sessions WHERE expires_at <= ?")) {
                for (const [k, v] of sessions.entries()) {
                  if (v.expires_at <= params[0]) sessions.delete(k);
                }
              } else if (sql.startsWith("INSERT INTO members")) {
                const [rut, employee_code, full_name, role] = params;
                const prev = members.get(rut);
                members.set(rut, {
                  rut,
                  employee_code,
                  full_name,
                  role,
                  active: 1,
                  password_hash: prev ? prev.password_hash : null,
                  created_at: prev ? prev.created_at : "2026-12-04"
                });
              } else if (sql.includes("SET password_hash = ?")) {
                const m = members.get(params[1]);
                if (m) m.password_hash = params[0];
              } else if (sql.includes("SET password_hash = NULL")) {
                const m = members.get(params[0]);
                if (m) m.password_hash = null;
              } else if (sql.includes("SET active = ?")) {
                const m = members.get(params[1]);
                if (m) m.active = params[0];
              } else if (sql.includes("SET full_name = ?")) {
                const m = members.get(params[1]);
                if (m) m.full_name = params[0];
              } else if (sql.startsWith("DELETE FROM members WHERE rut = ?")) {
                members.delete(params[0]);
              }
              return { success: true };
            }
          };
        },
        async all() {
          return {
            results: [...members.values()].map((m) => ({
              ...m,
              activated: m.password_hash ? 1 : 0
            }))
          };
        }
      };
    }
  };
}

test("valida y normaliza RUT chileno y verifica contraseñas PBKDF2", async () => {
  assert.equal(normalizeRut("11.111.111-1"), "11111111-1");
  assert.equal(isValidRut("11.111.111-1"), true);
  assert.equal(isValidRut("22.222.222-2"), true);
  assert.equal(isValidRut("11.111.111-9"), false);

  const hash = await hashPassword("claveSegura2026");
  assert.equal(await verifyPassword("claveSegura2026", hash), true);
  assert.equal(await verifyPassword("otraClave", hash), false);
});

test("flujo completo de autenticación RUT + código interno GY con D1, cookie HttpOnly, PDF en R2 y panel admin", async () => {
  const DB = createMockD1();
  DB.members.set("11111111-1", {
    rut: "11111111-1",
    employee_code: "gy00001",
    full_name: "Directiva Admin",
    role: "admin",
    active: 1,
    password_hash: null,
    created_at: "2026-12-04"
  });

  const env = {
    DB,
    DOCUMENTS: {
      get: async (key) => {
        if (key === "knowledge-index.json") return { json: async () => multiDocKnowledge };
        if (key === "contrato.pdf") return { body: "PDF-BYTES" };
        return null;
      }
    },
    AI: { run: async () => ({ response: "Respuesta oficial [ref 1]." }) },
    ASSETS: { fetch: () => new Response("public") }
  };

  // Sin sesión, bloquea recursos privados con 401
  const noCookie = await worker.fetch(new Request("https://example.test/api/knowledge"), env);
  assert.equal(noCookie.status, 401);

  // Rechaza activación si el código interno GY no coincide con el RUT
  const wrongCodeRes = await worker.fetch(
    new Request("https://example.test/api/auth/activate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rut: "11.111.111-1",
        employeeCode: "otro999",
        password: "miClave2026",
        confirmPassword: "miClave2026"
      })
    }),
    env
  );
  assert.equal(wrongCodeRes.status, 403);

  // Activar cuenta por primera vez con RUT + código GY correcto
  const activateRes = await worker.fetch(
    new Request("https://example.test/api/auth/activate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rut: "11.111.111-1",
        employeeCode: "GY00001",
        password: "miClave2026",
        confirmPassword: "miClave2026"
      })
    }),
    env
  );
  assert.equal(activateRes.status, 200);
  const setCookie = activateRes.headers.get("Set-Cookie");
  assert.match(setCookie, /sg_session=/);
  assert.match(setCookie, /HttpOnly/);
  const cookieHeader = setCookie.split(";")[0];

  // Con cookie válida, puede consultar /api/auth/me, /api/chat y /assets/contrato.pdf
  const meRes = await worker.fetch(
    new Request("https://example.test/api/auth/me", { headers: { Cookie: cookieHeader } }),
    env
  );
  assert.equal((await meRes.json()).authenticated, true);

  const pdfRes = await worker.fetch(
    new Request("https://example.test/assets/contrato.pdf", { headers: { Cookie: cookieHeader } }),
    env
  );
  assert.equal(pdfRes.status, 200);
  assert.equal(pdfRes.headers.get("Content-Type"), "application/pdf");

  // Admin no puede agregar socio con solo una palabra (exige nombre y apellido)
  const badNameRes = await worker.fetch(
    new Request("https://example.test/api/admin/members", {
      method: "POST",
      headers: { Cookie: cookieHeader, "Content-Type": "application/json" },
      body: JSON.stringify({
        rut: "22.222.222-2",
        employeeCode: "gy00002",
        fullName: "SoloNombre",
        role: "socio"
      })
    }),
    env
  );
  assert.equal(badNameRes.status, 400);

  // Admin agrega un socio normal con RUT + código GY + nombre y apellido
  const addSocioRes = await worker.fetch(
    new Request("https://example.test/api/admin/members", {
      method: "POST",
      headers: { Cookie: cookieHeader, "Content-Type": "application/json" },
      body: JSON.stringify({
        rut: "22.222.222-2",
        employeeCode: "gy00002",
        firstName: "Socio",
        lastName: "Prueba",
        role: "socio"
      })
    }),
    env
  );
  assert.equal(addSocioRes.status, 200);
  assert.equal(DB.members.has("22222222-2"), true);
  assert.equal(DB.members.get("22222222-2").full_name, "Socio Prueba");

  // Socio normal se activa y NO puede entrar al panel admin (403)
  const socioAct = await worker.fetch(
    new Request("https://example.test/api/auth/activate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rut: "22.222.222-2",
        employeeCode: "gy00002",
        password: "claveSocio1",
        confirmPassword: "claveSocio1"
      })
    }),
    env
  );
  const socioCookie = socioAct.headers.get("Set-Cookie").split(";")[0];
  const forbiddenAdmin = await worker.fetch(
    new Request("https://example.test/api/admin/members", { headers: { Cookie: socioCookie } }),
    env
  );
  assert.equal(forbiddenAdmin.status, 403);

  // Admin bloquea al socio -> su sesión queda revocada al instante (401)
  const blockRes = await worker.fetch(
    new Request("https://example.test/api/admin/members", {
      method: "PATCH",
      headers: { Cookie: cookieHeader, "Content-Type": "application/json" },
      body: JSON.stringify({ rut: "22.222.222-2", active: false })
    }),
    env
  );
  assert.equal(blockRes.status, 200);
  const revoked = await worker.fetch(
    new Request("https://example.test/api/knowledge", { headers: { Cookie: socioCookie } }),
    env
  );
  assert.equal(revoked.status, 401);

  // Admin no puede borrarse a sí mismo (400), pero sí puede borrar a otro socio (200)
  const selfDel = await worker.fetch(
    new Request("https://example.test/api/admin/members", {
      method: "DELETE",
      headers: { Cookie: cookieHeader, "Content-Type": "application/json" },
      body: JSON.stringify({ rut: "11.111.111-1" })
    }),
    env
  );
  assert.equal(selfDel.status, 400);

  const delSocio = await worker.fetch(
    new Request("https://example.test/api/admin/members", {
      method: "DELETE",
      headers: { Cookie: cookieHeader, "Content-Type": "application/json" },
      body: JSON.stringify({ rut: "22.222.222-2" })
    }),
    env
  );
  assert.equal(delSocio.status, 200);
  assert.equal(DB.members.has("22222222-2"), false);
});

test("lee índice de conocimiento y PDFs desde D1 cuando no hay R2 configurado", async () => {
  const indexBytes = Buffer.from(JSON.stringify(multiDocKnowledge), "utf8");
  const pdfBytes = Buffer.from("%PDF-1.4-TEST", "utf8");
  const docs = new Map([
    ["knowledge-index.json", { content_type: "application/json", chunks: [indexBytes.toString("base64")] }],
    ["rol-turnos-2027.pdf", { content_type: "application/pdf", chunks: [pdfBytes.toString("base64")] }]
  ]);

  const DB = createMockD1();
  DB.members.set("11111111-1", {
    rut: "11111111-1",
    employee_code: "gy00001",
    full_name: "Directiva Admin",
    role: "admin",
    active: 1,
    password_hash: null,
    created_at: "2026-12-04"
  });
  const basePrepare = DB.prepare.bind(DB);
  DB.prepare = (sql) => {
    if (sql.includes("FROM documents WHERE doc_key = ?")) {
      return {
        bind: (key) => ({
          first: async () => {
            const d = docs.get(key);
            return d ? { doc_key: key, content_type: d.content_type, byte_length: 100 } : null;
          }
        })
      };
    }
    if (sql.includes("FROM document_chunks WHERE doc_key = ?")) {
      return {
        bind: (key) => ({
          all: async () => ({
            results: (docs.get(key)?.chunks || []).map((data_base64) => ({ data_base64 }))
          })
        })
      };
    }
    return basePrepare(sql);
  };

  const env = {
    DB,
    AI: { run: async () => ({ response: "Contacto oficial [ref 1]." }) },
    ASSETS: { fetch: () => new Response("public") }
  };

  const act = await worker.fetch(
    new Request("https://example.test/api/auth/activate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rut: "11.111.111-1",
        employeeCode: "gy00001",
        password: "miClave2026",
        confirmPassword: "miClave2026"
      })
    }),
    env
  );
  const cookie = act.headers.get("Set-Cookie").split(";")[0];

  const kRes = await worker.fetch(
    new Request("https://example.test/api/knowledge", { headers: { Cookie: cookie } }),
    env
  );
  assert.equal(kRes.status, 200);
  assert.equal((await kRes.json()).totalDocuments, 3);

  const pRes = await worker.fetch(
    new Request("https://example.test/assets/rol-turnos-2027.pdf", { headers: { Cookie: cookie } }),
    env
  );
  assert.equal(pRes.status, 200);
  assert.equal(pRes.headers.get("Content-Type"), "application/pdf");
  assert.equal(await pRes.text(), "%PDF-1.4-TEST");

  // Cambio de contraseña autenticado + edición de nombre en admin + headers de seguridad
  const cpWrong = await worker.fetch(
    new Request("https://example.test/api/auth/change-password", {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        currentPassword: "incorrecta",
        newPassword: "nuevaClave2026",
        confirmPassword: "nuevaClave2026"
      })
    }),
    env
  );
  assert.equal(cpWrong.status, 401);

  const cpOk = await worker.fetch(
    new Request("https://example.test/api/auth/change-password", {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        currentPassword: "miClave2026",
        newPassword: "nuevaClave2026",
        confirmPassword: "nuevaClave2026"
      })
    }),
    env
  );
  assert.equal(cpOk.status, 200);

  const renameRes = await worker.fetch(
    new Request("https://example.test/api/admin/members", {
      method: "PATCH",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ rut: "11.111.111-1", fullName: "Juan Pérez" })
    }),
    env
  );
  assert.equal(renameRes.status, 200);
  assert.equal(DB.members.get("11111111-1").full_name, "Juan Pérez");

  const homeRes = await worker.fetch(new Request("https://example.test/"), env);
  assert.equal(homeRes.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(homeRes.headers.get("X-Frame-Options"), "SAMEORIGIN");
});

function createFullCommunityMockD1() {
  const base = createMockD1();
  const reports = [];
  const news = [];
  const docs = new Map();
  let reportSeq = 1;
  let newsSeq = 1;

  const basePrepare = base.prepare.bind(base);
  base.reports = reports;
  base.news = news;
  base.docs = docs;

  base.prepare = (sql) => {
    const normalizedSql = sql.replace(/\s+/g, " ").trim();

    if (normalizedSql.startsWith("DELETE FROM document_chunks WHERE doc_key = ?")) {
      return {
        bind: (key) => ({
          run: async () => {
            const d = docs.get(key);
            if (d) d.chunks = [];
            return { success: true };
          }
        })
      };
    }
    if (normalizedSql.startsWith("DELETE FROM documents WHERE doc_key = ?")) {
      return {
        bind: (key) => ({
          run: async () => {
            docs.delete(key);
            return { success: true };
          }
        })
      };
    }
    if (normalizedSql.startsWith("INSERT INTO documents")) {
      return {
        bind: (key, content_type, byte_length) => ({
          run: async () => {
            const prev = docs.get(key);
            docs.set(key, { doc_key: key, content_type, byte_length, chunks: prev?.chunks || [] });
            return { success: true };
          }
        })
      };
    }
    if (normalizedSql.startsWith("INSERT INTO document_chunks")) {
      return {
        bind: (key, idx, data_base64) => ({
          run: async () => {
            const d = docs.get(key);
            if (d) d.chunks[idx] = data_base64;
            return { success: true };
          }
        })
      };
    }
    if (normalizedSql.includes("FROM documents WHERE doc_key = ?")) {
      return {
        bind: (key) => ({
          first: async () => {
            const d = docs.get(key);
            return d ? { doc_key: key, content_type: d.content_type, byte_length: d.byte_length } : null;
          }
        })
      };
    }
    if (normalizedSql.includes("FROM document_chunks WHERE doc_key = ?")) {
      return {
        bind: (key) => ({
          all: async () => ({
            results: (docs.get(key)?.chunks || []).map((data_base64) => ({ data_base64 }))
          })
        })
      };
    }

    // REPORTS
    if (normalizedSql.startsWith("INSERT INTO reports")) {
      return {
        bind: (
          tracking_code,
          type,
          category,
          subject,
          description,
          is_anonymous,
          member_rut,
          member_name,
          attachment_key,
          attachment_name,
          attachment_type
        ) => ({
          run: async () => {
            const id = reportSeq++;
            const now = "2026-12-08 17:45:00";
            reports.push({
              id,
              tracking_code,
              type,
              category,
              subject,
              description,
              is_anonymous,
              member_rut,
              member_name,
              attachment_key,
              attachment_name,
              attachment_type,
              status: "recibido",
              admin_response: null,
              responded_by: null,
              responded_at: null,
              created_at: now,
              updated_at: now
            });
            return { success: true, meta: { last_row_id: id } };
          }
        })
      };
    }
    if (normalizedSql.startsWith("SELECT") && normalizedSql.includes("FROM reports WHERE tracking_code = ?")) {
      return {
        bind: (code) => ({
          first: async () => reports.find((r) => r.tracking_code === code) || null
        })
      };
    }
    if (normalizedSql.startsWith("SELECT") && normalizedSql.includes("FROM reports WHERE id = ?")) {
      return {
        bind: (id) => ({
          first: async () => reports.find((r) => r.id === id) || null
        })
      };
    }
    if (normalizedSql.includes("FROM reports WHERE member_rut = ?")) {
      return {
        bind: (rut) => ({
          all: async () => ({
            results: reports.filter((r) => r.member_rut === rut).reverse()
          })
        })
      };
    }
    if (normalizedSql.includes("FROM reports ORDER BY")) {
      return {
        all: async () => ({ results: [...reports].reverse() })
      };
    }
    if (normalizedSql.startsWith("UPDATE reports SET status = ?")) {
      return {
        bind: (status, admin_response, responded_by, responded_at, id) => ({
          run: async () => {
            const row = reports.find((r) => r.id === id);
            if (row) {
              row.status = status;
              row.admin_response = admin_response;
              row.responded_by = responded_by;
              row.responded_at = responded_at;
            }
            return { success: true };
          }
        })
      };
    }
    if (normalizedSql.startsWith("DELETE FROM reports WHERE id = ?")) {
      return {
        bind: (id) => ({
          run: async () => {
            const idx = reports.findIndex((r) => r.id === id);
            if (idx >= 0) reports.splice(idx, 1);
            return { success: true };
          }
        })
      };
    }

    // NEWS
    if (normalizedSql.startsWith("INSERT INTO news")) {
      return {
        bind: (
          title,
          category,
          body,
          pinned,
          is_public,
          attachment_key,
          attachment_name,
          attachment_type,
          author_name
        ) => ({
          run: async () => {
            const id = newsSeq++;
            const now = "2026-12-08 17:50:00";
            news.push({
              id,
              title,
              category,
              body,
              pinned,
              is_public,
              attachment_key,
              attachment_name,
              attachment_type,
              author_name,
              created_at: now,
              updated_at: now
            });
            return { success: true, meta: { last_row_id: id } };
          }
        })
      };
    }
    if (normalizedSql.startsWith("SELECT") && normalizedSql.includes("FROM news WHERE id = ?")) {
      return {
        bind: (id) => ({
          first: async () => news.find((n) => n.id === id) || null
        })
      };
    }
    if (normalizedSql.includes("FROM news WHERE is_public = 1")) {
      return {
        all: async () => ({
          results: news
            .filter((n) => n.is_public === 1)
            .sort((a, b) => b.pinned - a.pinned || b.id - a.id)
        })
      };
    }
    if (normalizedSql.includes("FROM news ORDER BY")) {
      return {
        all: async () => ({
          results: [...news].sort((a, b) => b.pinned - a.pinned || b.id - a.id)
        })
      };
    }
    if (normalizedSql.startsWith("UPDATE news SET title = ?")) {
      return {
        bind: (
          title,
          category,
          body,
          pinned,
          is_public,
          attachment_key,
          attachment_name,
          attachment_type,
          id
        ) => ({
          run: async () => {
            const row = news.find((n) => n.id === id);
            if (row) {
              Object.assign(row, {
                title,
                category,
                body,
                pinned,
                is_public,
                attachment_key,
                attachment_name,
                attachment_type
              });
            }
            return { success: true };
          }
        })
      };
    }
    if (normalizedSql.startsWith("DELETE FROM news WHERE id = ?")) {
      return {
        bind: (id) => ({
          run: async () => {
            const idx = news.findIndex((n) => n.id === id);
            if (idx >= 0) news.splice(idx, 1);
            return { success: true };
          }
        })
      };
    }

    return basePrepare(sql);
  };

  return base;
}

test("canal de denuncias, sugerencias y mejoras con anonimato real, seguimiento, adjuntos y gestión directiva", async () => {
  const DB = createFullCommunityMockD1();
  DB.members.set("11111111-1", {
    rut: "11111111-1",
    employee_code: "gy00001",
    full_name: "Manuel Rivera",
    role: "admin",
    active: 1,
    password_hash: null,
    created_at: "2026-12-08"
  });
  DB.members.set("22222222-2", {
    rut: "22222222-2",
    employee_code: "gy00002",
    full_name: "María Soto",
    role: "socio",
    active: 1,
    password_hash: null,
    created_at: "2026-12-08"
  });

  const env = {
    DB,
    ASSETS: { fetch: () => new Response("public") }
  };

  const actAdmin = await worker.fetch(
    new Request("https://example.test/api/auth/activate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rut: "11.111.111-1",
        employeeCode: "gy00001",
        password: "claveAdmin1",
        confirmPassword: "claveAdmin1"
      })
    }),
    env
  );
  const adminCookie = actAdmin.headers.get("Set-Cookie").split(";")[0];

  const actSocio = await worker.fetch(
    new Request("https://example.test/api/auth/activate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rut: "22.222.222-2",
        employeeCode: "gy00002",
        password: "claveSocio1",
        confirmPassword: "claveSocio1"
      })
    }),
    env
  );
  const socioCookie = actSocio.headers.get("Set-Cookie").split(";")[0];

  // 1. Socio envía denuncia anónima con adjunto PDF
  const samplePdfB64 = Buffer.from("%PDF-1.4-EVIDENCIA", "utf8").toString("base64");
  const anonRes = await worker.fetch(
    new Request("https://example.test/api/reports", {
      method: "POST",
      headers: { Cookie: socioCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "denuncia",
        category: "seguridad",
        subject: "Falta señalética en pasillo B",
        description: "En el turno noche falta iluminación y demarcación en pasillo B de vulcanizado.",
        isAnonymous: true,
        attachment: {
          name: "evidencia.pdf",
          type: "application/pdf",
          dataBase64: samplePdfB64
        }
      })
    }),
    env
  );
  assert.equal(anonRes.status, 201);
  const anonData = await anonRes.json();
  assert.match(anonData.report.trackingCode, /^S1-[A-Z0-9]{6}$/);
  assert.equal(anonData.report.isAnonymous, true);
  // Verificación de anonimato real en D1
  assert.equal(DB.reports[0].member_rut, null);
  assert.equal(DB.reports[0].member_name, null);

  // 2. Socio envía sugerencia identificada
  const sugRes = await worker.fetch(
    new Request("https://example.test/api/reports", {
      method: "POST",
      headers: { Cookie: socioCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "mejora",
        category: "beneficios",
        subject: "Nuevo convenio dental en Maipú",
        description: "Proponer un convenio dental cercano a plaza Maipú para socios y cargas.",
        isAnonymous: false
      })
    }),
    env
  );
  assert.equal(sugRes.status, 201);

  // 3. En "Mis envíos" del socio solo aparece la identificada (la anónima no guarda RUT)
  const myReportsRes = await worker.fetch(
    new Request("https://example.test/api/reports", { headers: { Cookie: socioCookie } }),
    env
  );
  assert.equal(myReportsRes.status, 200);
  const myReports = (await myReportsRes.json()).reports;
  assert.equal(myReports.length, 1);
  assert.equal(myReports[0].type, "mejora");

  // 4. Socio NO puede entrar a bandeja admin (403)
  const forbidden = await worker.fetch(
    new Request("https://example.test/api/admin/reports", { headers: { Cookie: socioCookie } }),
    env
  );
  assert.equal(forbidden.status, 403);

  // 5. Directiva lista casos y responde la denuncia anónima
  const adminListRes = await worker.fetch(
    new Request("https://example.test/api/admin/reports", { headers: { Cookie: adminCookie } }),
    env
  );
  assert.equal(adminListRes.status, 200);
  const adminList = await adminListRes.json();
  assert.equal(adminList.summary.total, 2);
  assert.equal(adminList.summary.denuncias, 1);

  const patchRes = await worker.fetch(
    new Request("https://example.test/api/admin/reports", {
      method: "PATCH",
      headers: { Cookie: adminCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        id: anonData.report.id,
        status: "en_gestion",
        adminResponse: "Ya notificamos al Comité Paritario para corregir la iluminación esta semana."
      })
    }),
    env
  );
  assert.equal(patchRes.status, 200);

  // 6. Socio consulta su código de seguimiento anónimo y ve la respuesta oficial
  const trackRes = await worker.fetch(
    new Request(`https://example.test/api/reports/track?code=${anonData.report.trackingCode}`, {
      headers: { Cookie: socioCookie }
    }),
    env
  );
  assert.equal(trackRes.status, 200);
  const tracked = (await trackRes.json()).report;
  assert.equal(tracked.status, "en_gestion");
  assert.match(tracked.adminResponse, /Comité Paritario/);
  assert.equal(tracked.memberRut, null);

  // 7. Adjunto protegido: requiere código o ser admin
  const attDenied = await worker.fetch(
    new Request(`https://example.test/api/reports/${anonData.report.id}/attachment`, {
      headers: { Cookie: socioCookie }
    }),
    env
  );
  assert.equal(attDenied.status, 403);

  const attAllowed = await worker.fetch(
    new Request(
      `https://example.test/api/reports/${anonData.report.id}/attachment?code=${anonData.report.trackingCode}`,
      { headers: { Cookie: socioCookie } }
    ),
    env
  );
  assert.equal(attAllowed.status, 200);
  assert.equal(await attAllowed.text(), "%PDF-1.4-EVIDENCIA");
});

test("gestor fácil de noticias (públicas y privadas), adjuntos protegidos e integración automática al Asistente IA", async () => {
  const DB = createFullCommunityMockD1();
  const indexBytes = Buffer.from(JSON.stringify(multiDocKnowledge), "utf8");
  DB.docs.set("knowledge-index.json", {
    doc_key: "knowledge-index.json",
    content_type: "application/json",
    byte_length: indexBytes.length,
    chunks: [indexBytes.toString("base64")]
  });

  DB.members.set("11111111-1", {
    rut: "11111111-1",
    employee_code: "gy00001",
    full_name: "Manuel Rivera",
    role: "admin",
    active: 1,
    password_hash: null,
    created_at: "2026-12-08"
  });
  DB.members.set("22222222-2", {
    rut: "22222222-2",
    employee_code: "gy00002",
    full_name: "María Soto",
    role: "socio",
    active: 1,
    password_hash: null,
    created_at: "2026-12-08"
  });

  const env = {
    DB,
    AI: {
      run: async (_model, payload) => {
        const prompt = payload.messages.at(-1).content;
        assert.match(prompt, /Asamblea Extraordinaria 19 de Diciembre/);
        return { response: "La Asamblea Extraordinaria será el viernes 19 de diciembre [ref 1]." };
      }
    },
    ASSETS: { fetch: () => new Response("public") }
  };

  const actAdmin = await worker.fetch(
    new Request("https://example.test/api/auth/activate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rut: "11.111.111-1",
        employeeCode: "gy00001",
        password: "claveAdmin1",
        confirmPassword: "claveAdmin1"
      })
    }),
    env
  );
  const adminCookie = actAdmin.headers.get("Set-Cookie").split(";")[0];

  const actSocio = await worker.fetch(
    new Request("https://example.test/api/auth/activate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rut: "22.222.222-2",
        employeeCode: "gy00002",
        password: "claveSocio1",
        confirmPassword: "claveSocio1"
      })
    }),
    env
  );
  const socioCookie = actSocio.headers.get("Set-Cookie").split(";")[0];

  // Socio no puede publicar noticias (403)
  const socioPublish = await worker.fetch(
    new Request("https://example.test/api/admin/news", {
      method: "POST",
      headers: { Cookie: socioCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Intento no autorizado",
        category: "comunicado",
        body: "Contenido de prueba de socio sin permiso."
      })
    }),
    env
  );
  assert.equal(socioPublish.status, 403);

  // Admin publica una noticia privada (solo socios) con PDF adjunto
  const privPdf = Buffer.from("%PDF-1.4-ACTA-PRIVADA", "utf8").toString("base64");
  const privRes = await worker.fetch(
    new Request("https://example.test/api/admin/news", {
      method: "POST",
      headers: { Cookie: adminCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Asamblea Extraordinaria 19 de Diciembre",
        category: "asamblea",
        body: "Se cita a todos los socios el viernes 19 de diciembre a las 16:00 hrs en sede Maipú.",
        pinned: true,
        isPublic: false,
        attachment: { name: "citacion.pdf", type: "application/pdf", dataBase64: privPdf }
      })
    }),
    env
  );
  assert.equal(privRes.status, 201);
  const privNews = (await privRes.json()).news;

  // Admin publica una noticia pública con imagen PNG válida (magic bytes reales)
  const pubImg = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]).toString("base64");
  const pubRes = await worker.fetch(
    new Request("https://example.test/api/admin/news", {
      method: "POST",
      headers: { Cookie: adminCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Torneo Deportivo Familiar Goodyear",
        category: "actividad",
        body: "Invitamos a toda la comunidad sindical al torneo deportivo de fin de año.",
        pinned: false,
        isPublic: true,
        attachment: { name: "afiche.png", type: "image/png", dataBase64: pubImg }
      })
    }),
    env
  );
  assert.equal(pubRes.status, 201);
  const pubNews = (await pubRes.json()).news;

  // Sin login: /api/public/news devuelve SOLO la noticia pública
  const publicFeedRes = await worker.fetch(new Request("https://example.test/api/public/news"), env);
  assert.equal(publicFeedRes.status, 200);
  const publicFeed = (await publicFeedRes.json()).news;
  assert.equal(publicFeed.length, 1);
  assert.equal(publicFeed[0].title, "Torneo Deportivo Familiar Goodyear");

  // Adjunto público es accesible sin login; adjunto privado exige login (401)
  const pubAtt = await worker.fetch(
    new Request(`https://example.test/api/news/${pubNews.id}/attachment`),
    env
  );
  assert.equal(pubAtt.status, 200);
  const privAttAnon = await worker.fetch(
    new Request(`https://example.test/api/news/${privNews.id}/attachment`),
    env
  );
  assert.equal(privAttAnon.status, 401);
  const privAttSocio = await worker.fetch(
    new Request(`https://example.test/api/news/${privNews.id}/attachment`, {
      headers: { Cookie: socioCookie }
    }),
    env
  );
  assert.equal(privAttSocio.status, 200);

  // Con login: /api/news devuelve ambas (la fijada primero)
  const memberFeedRes = await worker.fetch(
    new Request("https://example.test/api/news", { headers: { Cookie: socioCookie } }),
    env
  );
  assert.equal(memberFeedRes.status, 200);
  const memberFeed = (await memberFeedRes.json()).news;
  assert.equal(memberFeed.length, 2);
  assert.equal(memberFeed[0].id, privNews.id);

  // Asistente IA encuentra automáticamente la noticia recién publicada en D1
  const chatRes = await worker.fetch(
    new Request("https://example.test/api/chat", {
      method: "POST",
      headers: { Cookie: socioCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        question: "¿Cuándo es la Asamblea Extraordinaria de diciembre?",
        history: [],
        category: "comunicados"
      })
    }),
    env
  );
  assert.equal(chatRes.status, 200);
  const chatData = await chatRes.json();
  assert.match(chatData.answer, /19 de diciembre/);
  assert.equal(chatData.sources[0].docId, "noticias-recientes");

  // Admin elimina la noticia y se limpia también su adjunto
  const delRes = await worker.fetch(
    new Request("https://example.test/api/admin/news", {
      method: "DELETE",
      headers: { Cookie: adminCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ id: privNews.id })
    }),
    env
  );
  assert.equal(delRes.status, 200);
  assert.equal(DB.news.length, 1);
});

test("auditoría de seguridad: bloquea bypass /assets/uploads, archivos falsos, CSRF cross-origin, URLs malformadas y revoca sesiones al cambiar clave", async () => {
  const DB = createFullCommunityMockD1();
  const indexBytes = Buffer.from(JSON.stringify(multiDocKnowledge), "utf8");
  DB.docs.set("knowledge-index.json", {
    doc_key: "knowledge-index.json",
    content_type: "application/json",
    byte_length: indexBytes.length,
    chunks: [indexBytes.toString("base64")]
  });
  DB.members.set("22222222-2", {
    rut: "22222222-2",
    employee_code: "gy00002",
    full_name: "María Soto",
    role: "socio",
    active: 1,
    password_hash: null,
    created_at: "2026-12-08"
  });

  const env = { DB, ASSETS: { fetch: () => new Response("<html>ok</html>") } };

  // Activar y crear 2 sesiones distintas del mismo socio
  const act = await worker.fetch(
    new Request("https://example.test/api/auth/activate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rut: "22.222.222-2",
        employeeCode: "gy00002",
        password: "claveInicial1",
        confirmPassword: "claveInicial1"
      })
    }),
    env
  );
  const session1 = act.headers.get("Set-Cookie").split(";")[0];

  const login2 = await worker.fetch(
    new Request("https://example.test/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rut: "22.222.222-2", password: "claveInicial1" })
    }),
    env
  );
  const session2 = login2.headers.get("Set-Cookie").split(";")[0];

  // 1. Subir un adjunto válido en denuncia y comprobar que /assets/uploads/reports/... está BLOQUEADO (400)
  const pdfB64 = Buffer.from("%PDF-1.4-PRIVADO", "utf8").toString("base64");
  const repRes = await worker.fetch(
    new Request("https://example.test/api/reports", {
      method: "POST",
      headers: { Cookie: session1, "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "denuncia",
        category: "seguridad",
        subject: "Prueba de aislamiento",
        description: "Detalle suficiente para probar aislamiento de archivos.",
        isAnonymous: true,
        attachment: { name: "privado.pdf", type: "application/pdf", dataBase64: pdfB64 }
      })
    }),
    env
  );
  assert.equal(repRes.status, 201);
  const reportKey = DB.reports[0].attachment_key;

  const bypassUpload = await worker.fetch(
    new Request(`https://example.test/assets/${reportKey}`, { headers: { Cookie: session1 } }),
    env
  );
  assert.equal(bypassUpload.status, 400);

  const bypassIndex = await worker.fetch(
    new Request("https://example.test/assets/knowledge-index.json", { headers: { Cookie: session1 } }),
    env
  );
  assert.equal(bypassIndex.status, 400);

  // 2. URL con encoding malformado devuelve 400 (no 500)
  const malformedUrl = await worker.fetch(
    new Request("https://example.test/assets/%E0%A4%A.pdf", { headers: { Cookie: session1 } }),
    env
  );
  assert.equal(malformedUrl.status, 400);

  // 3. Rechaza HTML disfrazado de PNG (validación de magic bytes)
  const fakePng = Buffer.from("<script>alert(1)</script>", "utf8").toString("base64");
  const badUpload = await worker.fetch(
    new Request("https://example.test/api/reports", {
      method: "POST",
      headers: { Cookie: session1, "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "sugerencia",
        category: "otro",
        subject: "Archivo malicioso",
        description: "Intento de subir HTML disfrazado de imagen PNG.",
        isAnonymous: false,
        attachment: { name: "evil.png", type: "image/png", dataBase64: fakePng }
      })
    }),
    env
  );
  assert.equal(badUpload.status, 400);

  // 4. Bloquea mutación cross-origin (CSRF) con 403
  const csrfAttempt = await worker.fetch(
    new Request("https://example.test/api/reports", {
      method: "POST",
      headers: {
        Cookie: session1,
        Origin: "https://sitio-externo-malicioso.example",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        type: "sugerencia",
        category: "otro",
        subject: "CSRF",
        description: "Solicitud enviada desde otro origen."
      })
    }),
    env
  );
  assert.equal(csrfAttempt.status, 403);

  // 5. Al cambiar contraseña con session1, session2 queda revocada automáticamente (401) y session1 sigue activa
  const cpRes = await worker.fetch(
    new Request("https://example.test/api/auth/change-password", {
      method: "POST",
      headers: { Cookie: session1, "Content-Type": "application/json" },
      body: JSON.stringify({
        currentPassword: "claveInicial1",
        newPassword: "claveNueva2026",
        confirmPassword: "claveNueva2026"
      })
    }),
    env
  );
  assert.equal(cpRes.status, 200);

  const s1Check = await worker.fetch(
    new Request("https://example.test/api/auth/me", { headers: { Cookie: session1 } }),
    env
  );
  assert.equal((await s1Check.json()).authenticated, true);

  const s2Check = await worker.fetch(
    new Request("https://example.test/api/auth/me", { headers: { Cookie: session2 } }),
    env
  );
  assert.equal((await s2Check.json()).authenticated, false);

  // 6. Cabeceras de seguridad CSP, HSTS y Permissions-Policy en portada HTTPS
  const homeRes = await worker.fetch(new Request("https://example.test/"), env);
  assert.match(homeRes.headers.get("Content-Security-Policy") || "", /default-src 'self'/);
  assert.match(homeRes.headers.get("Strict-Transport-Security") || "", /max-age=/);
  assert.ok(homeRes.headers.get("Permissions-Policy"));
});
