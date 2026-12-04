const loginModal = document.querySelector("#login-modal");
const portalModal = document.querySelector("#portal-modal");
const loginForm = document.querySelector("#login-form");
const portalContent = document.querySelector("#portal-content");

document.querySelectorAll("[data-open-login]").forEach((button) => {
  button.addEventListener("click", () => loginModal.showModal());
});

document.querySelector(".modal-close").addEventListener("click", () => loginModal.close());
document.querySelector(".portal-close").addEventListener("click", () => portalModal.close());

document.querySelector(".menu-toggle").addEventListener("click", (event) => {
  const nav = document.querySelector(".nav");
  const isOpen = nav.classList.toggle("open");
  event.currentTarget.setAttribute("aria-expanded", String(isOpen));
});

document.querySelectorAll(".nav a").forEach((link) => {
  link.addEventListener("click", () => {
    document.querySelector(".nav").classList.remove("open");
    document.querySelector(".menu-toggle").setAttribute("aria-expanded", "false");
  });
});

document.querySelector(".password-toggle").addEventListener("click", (event) => {
  const password = document.querySelector("#password");
  const show = password.type === "password";
  password.type = show ? "text" : "password";
  event.currentTarget.setAttribute("aria-label", show ? "Ocultar contraseña" : "Mostrar contraseña");
});

document.querySelector(".forgot").addEventListener("click", () => {
  document.querySelector("#form-error").textContent =
    "Prueba con el usuario socio.demo y la clave demo2026. Es una cuenta ficticia de demostración.";
});

// Public demo credentials only; never use this check to protect real member data.
function isDemoMember(username, password) {
  return username.trim().toLowerCase() === "socio.demo" && password === "demo2026";
}

loginForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const rut = document.querySelector("#rut").value.trim();
  const password = document.querySelector("#password").value;
  const error = document.querySelector("#form-error");

  if (!isDemoMember(rut, password)) {
    error.textContent = "Usuario o contraseña incorrectos. Solo está habilitado el socio de prueba.";
    return;
  }

  error.textContent = "";
  document.querySelector("#password").value = "";
  loginModal.close();
  portalModal.showModal();
  renderPortal("turnos");
});

document.querySelector("#logout").addEventListener("click", () => {
  portalModal.close();
  loginForm.reset();
});

const portalTemplates = {
  turnos: `
    <h2>Rol de turnos anual</h2>
    <p class="portal-subtitle">Documento oficial disponible para socios acreditados</p>
    <div class="turnos-card">
      <div class="turnos-toolbar">
        <strong>Rol de turnos 2027</strong>
        <button type="button" onclick="window.open('assets/rol-turnos-2027.pdf','_blank')">Abrir / descargar PDF</button>
      </div>
      <iframe
        title="Rol de turnos 2027"
        src="assets/rol-turnos-2027.pdf#view=FitH"
        style="width:100%;height:420px;border:0;background:#edf1f5"
      ></iframe>
    </div>
  `,
  beneficios: `
    <h2>Beneficios y convenios</h2>
    <p class="portal-subtitle">Información vigente exclusiva para socios</p>
    <div class="resource-grid">
      <article class="resource-card"><h3>Convenios salud y bienestar</h3><p>Centros médicos, dentales y ópticos adheridos.</p><a href="#">Ver convenios →</a></article>
      <article class="resource-card"><h3>Bonos y asignaciones</h3><p>Fechas, montos y requisitos de cada beneficio.</p><a href="#">Consultar beneficios →</a></article>
      <article class="resource-card"><h3>Recreación familiar</h3><p>Actividades y convenios disponibles para socios.</p><a href="#">Ver actividades →</a></article>
      <article class="resource-card"><h3>Beneficios sociales</h3><p>Información sobre apoyos y préstamos sindicales.</p><a href="#">Ver requisitos →</a></article>
    </div>
  `,
  comunicados: `
    <h2>Comunicados y actas</h2>
    <p class="portal-subtitle">Información oficial de la directiva sindical</p>
    <div class="resource-grid">
      <article class="resource-card"><h3>Última asamblea</h3><p>Acuerdos y temas tratados en la reunión ordinaria.</p><a href="#">Leer comunicado →</a></article>
      <article class="resource-card"><h3>Próxima citación</h3><p>Fecha y lugar de la próxima instancia de participación.</p><a href="#">Ver detalle →</a></article>
      <article class="resource-card"><h3>Convenio colectivo</h3><p>Actualizaciones y hitos de negociación disponibles.</p><a href="#">Consultar →</a></article>
      <article class="resource-card"><h3>Preguntas frecuentes</h3><p>Licencias, préstamos solidarios y estatutos sindicales.</p><a href="#">Ver respuestas →</a></article>
    </div>
  `,
  contactos: `
    <h2>Directorio de contactos</h2>
    <p class="portal-subtitle">Canales oficiales para gestionar tus trámites</p>
    <div class="resource-grid">
      <article class="resource-card"><h3>Recursos Humanos</h3><p>Liquidaciones, licencias médicas y beneficios laborales.</p><a href="mailto:rrhh@sindicato1goodyear.cl">Enviar correo →</a></article>
      <article class="resource-card"><h3>Directiva sindical</h3><p>Apoyo laboral urgente y orientación gremial.</p><a href="mailto:directiva@sindicato1goodyear.cl">Enviar correo →</a></article>
      <article class="resource-card"><h3>Bienestar</h3><p>Consultas sobre convenios y apoyo a socios.</p><a href="mailto:bienestar@sindicato1goodyear.cl">Enviar correo →</a></article>
      <article class="resource-card"><h3>Prevención</h3><p>Contacto para consultas asociadas a seguridad laboral.</p><a href="mailto:prevencion@sindicato1goodyear.cl">Enviar correo →</a></article>
    </div>
  `,
  convenio: `
    <h2>Asistente del contrato colectivo</h2>
    <p class="portal-subtitle">Prueba de Workers AI con contenido ficticio. No interpreta el contrato real.</p>
    <div class="contract-layout">
      <section class="contract-chat">
        <div class="chat-messages" id="chat-messages" aria-live="polite">
          <div class="chat-message assistant">
            Hola. Esta prueba consulta Workers AI con un documento ficticio, no con tu contrato. Puedes preguntar por bonos y repreguntar por sus requisitos o fechas. No incluyas información personal ni fragmentos de documentos privados.
          </div>
        </div>
        <form class="chat-form" id="chat-form">
          <input id="chat-input" type="text" placeholder="Prueba: ¿qué bonos hay en el ejemplo?" maxlength="1000" autocomplete="off" required />
          <button type="submit" aria-label="Enviar consulta">→</button>
        </form>
      </section>
      <aside class="contract-side">
        <a href="assets/contrato-colectivo-2025-2028.pdf" target="_blank" rel="noopener">
          Ver contrato completo <span>↗</span>
        </a>
        <div class="contract-suggestions">
          <strong>Consultas frecuentes</strong>
          <button type="button" data-question="¿Cuánto duran las vacaciones?">Vacaciones</button>
          <button type="button" data-question="¿Qué beneficios o bonos existen?">Beneficios y bonos</button>
          <button type="button" data-question="¿Cómo funciona la jornada y los turnos?">Jornada y turnos</button>
          <button type="button" data-question="¿Qué dice sobre licencias médicas?">Licencias médicas</button>
          <button type="button" data-question="¿Qué beneficios de salud existen?">Beneficios de salud</button>
        </div>
      </aside>
    </div>
  `
};

function renderPortal(section) {
  portalContent.innerHTML = portalTemplates[section];
  document.querySelectorAll(".portal-nav button").forEach((button) => {
    button.classList.toggle("active", button.dataset.section === section);
  });
  if (section === "convenio") setupContractChat();
}

document.querySelectorAll(".portal-nav button").forEach((button) => {
  button.addEventListener("click", () => renderPortal(button.dataset.section));
});

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function setupContractChat() {
  const form = document.querySelector("#chat-form");
  const input = document.querySelector("#chat-input");
  const messages = document.querySelector("#chat-messages");
  if (!form || !input || !messages) return;
  const history = [];
  let busy = false;

  async function submitQuestion(question) {
    if (busy) return;
    busy = true;
    input.disabled = true;
    form.querySelector("button").disabled = true;
    const safeQuestion = escapeHtml(question);
    messages.insertAdjacentHTML("beforeend", `<div class="chat-message user">${safeQuestion}</div>`);
    const thinking = document.createElement("div");
    thinking.className = "chat-message assistant typing";
    thinking.innerHTML = "<span></span><span></span><span></span>";
    messages.appendChild(thinking);
    messages.scrollTop = messages.scrollHeight;

    try {
      const response = await fetch("api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, history: history.slice(-3) })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "No pude consultar Workers AI.");
      thinking.className = "chat-message assistant";
      thinking.textContent = (result.demo ? "DEMOSTRACIÓN FICTICIA · No corresponde al contrato real.\n\n" : "") + result.answer;
      if (result.pages.length) {
        const label = document.createElement("div");
        label.textContent = "Páginas consultadas:";
        thinking.appendChild(label);
        result.pages.forEach((page) => {
          const link = document.createElement("a");
          link.className = "answer-source";
          link.href = `assets/contrato-colectivo-2025-2028.pdf#page=${page}`;
          link.target = "_blank";
          link.rel = "noopener";
          link.textContent = `Página ${page} ↗`;
          thinking.appendChild(link);
        });
      }
      history.push({ question, answer: result.answer.slice(0, 2000) });
    } catch (error) {
      thinking.className = "chat-message assistant";
      thinking.textContent = error.message || "No pude revisar el contrato en este momento.";
    } finally {
      busy = false;
      input.disabled = false;
      form.querySelector("button").disabled = false;
    }
    messages.scrollTop = messages.scrollHeight;
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const question = input.value.trim();
    if (!question) return;
    input.value = "";
    submitQuestion(question);
  });

  document.querySelectorAll("[data-question]").forEach((button) => {
    button.addEventListener("click", () => submitQuestion(button.dataset.question));
  });
}

[...document.querySelectorAll("dialog")].forEach((dialog) => {
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
});
