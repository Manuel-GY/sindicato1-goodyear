import { handleAuthenticatedChat } from "./worker.mjs";

// Synthetic material only: no files from the private assets directory are used here.
const examples = [
  { n: 1, text: "DOCUMENTO FICTICIO DE DEMOSTRACIÓN. No describe derechos ni acuerdos reales. Bonos y beneficios: en este ejemplo existe un bono escolar de $10.000 por hijo estudiante. Para solicitarlo se presenta un certificado de alumno regular durante marzo. El bono se paga en abril. No hay otros bonos definidos en este ejemplo." },
  { n: 2, text: "DOCUMENTO FICTICIO DE DEMOSTRACIÓN. No describe derechos ni acuerdos reales. Vacaciones y feriado: este ejemplo no fija una duración ni un monto. Para consultar fechas disponibles, la persona debe pedir orientación al área correspondiente. No se puede deducir una cantidad de días de este ejemplo." },
  { n: 3, text: "DOCUMENTO FICTICIO DE DEMOSTRACIÓN. No describe derechos ni acuerdos reales. Jornada y turnos: en este ejemplo los horarios se comunican mediante un calendario separado. No se incluye aquí una rotación ni una distribución horaria concreta." },
  { n: 4, text: "DOCUMENTO FICTICIO DE DEMOSTRACIÓN. No describe derechos ni acuerdos reales. Licencia médica, salud y seguro: este ejemplo solo indica que se consulta el procedimiento al área de atención. No establece coberturas, reembolsos, plazos ni pagos." }
];

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/api/chat") return new Response("No encontrado", { status: 404 });
    if (request.method !== "POST") return new Response("Método no permitido", { status: 405 });
    const response = await handleAuthenticatedChat(request, {
      AI: env.AI,
      DOCUMENTS: { get: async () => ({ json: async () => examples }) }
    });
    const result = await response.json();
    if (!response.ok) return Response.json({
      error: "No se pudo consultar Workers AI. Verifica la conexión y la disponibilidad del modelo en tu cuenta."
    }, { status: response.status });
    return Response.json({
      answer: result.answer.replace(/\[p\.\s*(\d+)\]/gi, "(ejemplo $1)"),
      pages: [],
      demo: true
    }, { headers: { "Cache-Control": "no-store" } });
  }
};
