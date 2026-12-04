import { LOCAL_KNOWLEDGE_INDEX } from "../data/local-knowledge.mjs";
import { handleAuthenticatedChat, handleKnowledgeSummary } from "./worker.mjs";

// Local-only worker for testing on 127.0.0.1 with gitignored private PDFs + editable knowledge/.
const localDocuments = {
  get: async (key) =>
    key === "knowledge-index.json" ? { json: async () => LOCAL_KNOWLEDGE_INDEX } : null
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/knowledge") {
      if (request.method !== "GET") {
        return new Response("Método no permitido", { status: 405 });
      }
      const response = await handleKnowledgeSummary({ DOCUMENTS: localDocuments });
      const data = await response.json();
      return Response.json(
        { ...data, mode: "local-full" },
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
      DOCUMENTS: localDocuments
    });
    const result = await response.json();
    if (!response.ok) {
      return Response.json(
        {
          error:
            result.error ||
            "No se pudo consultar Workers AI. Verifica tu sesión de Cloudflare (npx wrangler login)."
        },
        { status: response.status, headers: { "Cache-Control": "no-store" } }
      );
    }

    return Response.json(
      {
        ...result,
        mode: "local-full"
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }
};
