import { KNOWLEDGE_INDEX } from "./knowledge-bundle.mjs";
import { handleAuthenticatedChat, handleKnowledgeSummary } from "./worker.mjs";

// Uses only the non-private editable knowledge base from knowledge/ (never private PDFs from assets/).
const demoDocuments = {
  get: async (key) =>
    key === "knowledge-index.json" ? { json: async () => KNOWLEDGE_INDEX } : null
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/knowledge") {
      if (request.method !== "GET") {
        return new Response("Método no permitido", { status: 405 });
      }
      const response = await handleKnowledgeSummary({ DOCUMENTS: demoDocuments });
      const data = await response.json();
      return Response.json(
        { ...data, mode: "local-knowledge" },
        { status: response.status, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (url.pathname !== "/api/chat") {
      return new Response("No encontrado", { status: 404 });
    }
    if (request.method !== "POST") {
      return new Response("Método no permitido", { status: 405 });
    }

    const response = await handleAuthenticatedChat(request, {
      AI: env.AI,
      DOCUMENTS: demoDocuments
    });
    const result = await response.json();
    if (!response.ok) {
      return Response.json(
        {
          error:
            result.error ||
            "No se pudo consultar Workers AI. Verifica la conexión y la disponibilidad del modelo en tu cuenta."
        },
        { status: response.status, headers: { "Cache-Control": "no-store" } }
      );
    }

    return Response.json(
      {
        answer: result.answer,
        pages: [],
        sources: (result.sources || []).map((source) => ({
          ...source,
          href: null
        })),
        mode: "local-knowledge"
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }
};
