import test from "node:test";
import assert from "node:assert/strict";
import worker, { generateAnswer, handleAuthenticatedChat, retrieve } from "./worker.mjs";
import demoWorker from "./demo-worker.mjs";

const pages = [
  { n: 1, text: "La empresa entrega un préstamo escolar de $250.000 por hijo." },
  { n: 2, text: "Se establece un aguinaldo de navidad para los trabajadores." }
];

test("recupera la página relevante y conserva el tema en una repregunta", () => {
  assert.equal(retrieve(pages, "¿Cuánto es el préstamo escolar?", [])[0].n, 1);
  assert.equal(retrieve(pages, "¿Y cuándo se paga?", [{ question: "préstamo escolar" }])[0].n, 1);
  assert.deepEqual(retrieve(pages, "unicornios intergalácticos", []), []);
});

test("envía el contexto al modelo y conserva sus referencias", async () => {
  const ai = { async run(model, payload) {
    assert.match(model, /@cf\/meta\//);
    assert.match(payload.messages.at(-1).content, /\[Página 1\]/);
    return { response: "El préstamo es de $250.000 [p. 1]." };
  } };
  assert.deepEqual(await generateAnswer(ai, pages, "préstamo escolar", []), {
    answer: "El préstamo es de $250.000 [p. 1].", pages: [1]
  });
});

test("rechaza páginas no entregadas al modelo", async () => {
  const result = await generateAnswer({ run: async () => ({ response: "Inventado [p. 99]" }) }, pages, "préstamo escolar", []);
  assert.match(result.answer, /No pude verificar/);
  assert.ok(!result.pages.includes(99));
});

test("bloquea API y documentos hasta conectar autenticación real", async () => {
  const env = { ASSETS: { fetch: () => new Response("public") } };
  for (const path of ["/api/chat", "/assets/contrato-colectivo-2025-2028.pdf", "/api/documents/turnos"]) {
    const response = await worker.fetch(new Request(`https://example.test${path}`), env);
    assert.equal(response.status, 503);
  }
  assert.equal((await worker.fetch(new Request("https://example.test/"), env)).status, 200);
});

test("procesa una consulta autenticada usando el índice privado simulado", async () => {
  const env = {
    DOCUMENTS: { get: async key => key === "contrato-texto.json" ? { json: async () => pages } : null },
    AI: { run: async () => ({ response: "El préstamo es reembolsable [p. 1]." }) }
  };
  const request = new Request("https://example.test/api/chat", {
    method: "POST", body: JSON.stringify({ question: "préstamo escolar", history: [] })
  });
  const response = await handleAuthenticatedChat(request, env);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).pages, [1]);
});

test("la prueba de Cloudflare usa solo contexto ficticio y no enlaza páginas reales", async () => {
  const env = {
    DOCUMENTS: { get: () => { throw new Error("No debe leer documentos privados"); } },
    AI: { run: async (_model, payload) => {
      assert.match(payload.messages.at(-1).content, /DOCUMENTO FICTICIO DE DEMOSTRACIÓN/);
      return { response: "El bono del ejemplo se paga en abril [p. 1]." };
    } }
  };
  const response = await demoWorker.fetch(new Request("http://localhost/api/chat", {
    method: "POST", body: JSON.stringify({ question: "bonos", history: [] })
  }), env);
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(result.demo, true);
  assert.deepEqual(result.pages, []);
  assert.match(result.answer, /\(ejemplo 1\)/);
});

test("la demo rechaza consultas inválidas antes de llamar a la IA", async () => {
  const response = await demoWorker.fetch(new Request("http://localhost/api/chat", {
    method: "POST", body: JSON.stringify({ question: "", history: [] })
  }), { AI: { run: () => { throw new Error("No debe invocar IA"); } } });
  assert.equal(response.status, 400);
});
