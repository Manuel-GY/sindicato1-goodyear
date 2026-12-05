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
              } else if (sql.startsWith("DELETE FROM sessions WHERE rut = ?")) {
                for (const [k, v] of sessions.entries()) {
                  if (v.rut === params[0]) sessions.delete(k);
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
