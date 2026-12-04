const loginModal = document.querySelector("#login-modal");
const portalModal = document.querySelector("#portal-modal");
const loginForm = document.querySelector("#login-form");
const portalContent = document.querySelector("#portal-content");
const portalMemberName = document.querySelector("#portal-member-name");
const portalAdminTab = document.querySelector("#portal-admin-tab");
const formError = document.querySelector("#form-error");
const rutInput = document.querySelector("#rut");
const employeeCodeWrap = document.querySelector("#employee-code-wrap");
const employeeCodeInput = document.querySelector("#employee-code");
const passwordInput = document.querySelector("#password");
const confirmPasswordWrap = document.querySelector("#confirm-password-wrap");
const confirmPasswordInput = document.querySelector("#confirm-password");
const rememberInput = document.querySelector("#remember");
const authTitle = document.querySelector("#auth-title");
const authDesc = document.querySelector("#auth-desc");
const passwordLabel = document.querySelector("#password-label");
const authSubmit = document.querySelector("#auth-submit");
const navLoginBtn = document.querySelector(".nav-login");

const aiWidgetRoot = document.querySelector("#ai-widget-root");
const aiDrawer = document.querySelector("#ai-drawer");
const aiDrawerAvatar = document.querySelector("#ai-drawer-avatar");
const aiFab = document.querySelector("#ai-fab");
const aiFabDot = document.querySelector("#ai-fab-dot");
const aiDrawerClose = document.querySelector("#ai-drawer-close");
const aiLockedView = document.querySelector("#ai-locked-view");
const aiChatBody = document.querySelector("#ai-chat-body");
const aiOpenLoginBtn = document.querySelector("#ai-open-login");
const aiStatusEl = document.querySelector("#ai-status");
const chatClearBtn = document.querySelector("#chat-clear");
const chatCategoriesEl = document.querySelector("#chat-categories");
const chatMessagesEl = document.querySelector("#chat-messages");
const chatQuickChipsEl = document.querySelector("#ai-quick-chips");
const chatForm = document.querySelector("#chat-form");
const chatInput = document.querySelector("#chat-input");

let authMode = "login";
let currentMember = null;
let openDrawerAfterLogin = false;
let chatBusy = false;

const chatSession = {
  category: "all",
  history: [],
  messages: [],
  knowledge: null
};

function formatRutDisplay(value) {
  const cleaned = String(value || "").toLowerCase().replace(/[^0-9k]/g, "");
  if (cleaned.length < 2) return value;
  const body = cleaned.slice(0, -1).replace(/^0+/, "");
  const dv = cleaned.slice(-1).toUpperCase();
  if (!body) return value;
  const withDots = body.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${withDots}-${dv}`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function setAuthMode(mode) {
  authMode = mode === "activate" ? "activate" : "login";
  document.querySelectorAll("[data-auth-mode]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.authMode === authMode);
  });
  const isActivate = authMode === "activate";
  employeeCodeWrap.hidden = !isActivate;
  employeeCodeInput.required = isActivate;
  confirmPasswordWrap.hidden = !isActivate;
  confirmPasswordInput.required = isActivate;
  if (!isActivate) {
    employeeCodeInput.value = "";
    confirmPasswordInput.value = "";
  }
  authTitle.textContent = isActivate ? "Activar cuenta" : "Iniciar sesión";
  authDesc.textContent = isActivate
    ? "Valida tu identidad con tu RUT y código interno Goodyear para crear tu contraseña por primera vez."
    : "Ingresa con tu RUT de socio habilitado y tu contraseña.";
  passwordLabel.textContent = isActivate ? "Crea tu contraseña" : "Contraseña";
  passwordInput.autocomplete = isActivate ? "new-password" : "current-password";
  authSubmit.textContent = isActivate ? "Activar e ingresar" : "Ingresar al portal";
  formError.textContent = "";
}

function syncWidgetMount() {
  if (!aiWidgetRoot) return;
  const targetParent = portalModal.open ? portalModal : document.body;
  if (aiWidgetRoot.parentElement !== targetParent) {
    targetParent.appendChild(aiWidgetRoot);
  }
}

function setDrawerOpen(open) {
  aiDrawer.hidden = !open;
  aiFab.classList.toggle("open", open);
  aiFab.setAttribute("aria-expanded", String(open));
  if (open && currentMember) {
    renderStoredMessages();
    if (!chatSession.knowledge) loadKnowledgeSummary();
    setTimeout(() => chatInput?.focus(), 60);
  }
}

function syncAssistantAuthState() {
  const loggedIn = Boolean(currentMember);
  aiWidgetRoot.hidden = !loggedIn;
  aiLockedView.hidden = loggedIn;
  aiChatBody.hidden = !loggedIn;
  aiFabDot.hidden = !loggedIn;
  chatClearBtn.hidden = !loggedIn;

  if (!loggedIn) {
    setDrawerOpen(false);
    aiStatusEl.textContent = "Exclusivo para socios";
  } else if (chatSession.knowledge) {
    aiStatusEl.textContent = `En línea · ${chatSession.knowledge.totalDocuments} documentos oficiales`;
  } else {
    aiStatusEl.textContent = "En línea · Cargando documentos...";
    loadKnowledgeSummary();
  }
}

function applyAuthenticatedMember(member) {
  currentMember = member;
  if (member) {
    const roleLabel = member.role === "admin" ? " · Directiva" : "";
    portalMemberName.textContent = `${member.fullName}${roleLabel}`;
    portalAdminTab.hidden = member.role !== "admin";
    if (navLoginBtn) {
      const firstName = member.fullName.split(" ")[0] || "Socio";
      navLoginBtn.innerHTML = `${escapeHtml(firstName)} · Portal <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h12M13 7l5 5-5 5"/></svg>`;
    }
  } else {
    portalMemberName.textContent = "Portal de socios";
    portalAdminTab.hidden = true;
    chatSession.knowledge = null;
    if (navLoginBtn) {
      navLoginBtn.innerHTML = `Acceso socios <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h12M13 7l5 5-5 5"/></svg>`;
    }
  }
  syncAssistantAuthState();
}

function openPortalForMember(member, initialSection = "turnos") {
  applyAuthenticatedMember(member);
  if (loginModal.open) loginModal.close();
  if (!portalModal.open) portalModal.showModal();
  syncWidgetMount();
  renderPortal(initialSection);
}

async function checkExistingSession() {
  try {
    const response = await fetch("api/auth/me");
    if (!response.ok) return null;
    const data = await response.json();
    if (data.authenticated && data.member) {
      applyAuthenticatedMember(data.member);
      return data.member;
    }
  } catch {
    // Ignore passive check error
  }
  return null;
}

document.querySelectorAll("[data-auth-mode]").forEach((button) => {
  button.addEventListener("click", () => setAuthMode(button.dataset.authMode));
});

rutInput.addEventListener("blur", () => {
  if (rutInput.value.trim()) {
    rutInput.value = formatRutDisplay(rutInput.value.trim());
  }
});

document.querySelectorAll("[data-open-login]").forEach((button) => {
  button.addEventListener("click", async () => {
    openDrawerAfterLogin = false;
    if (currentMember) {
      openPortalForMember(currentMember);
      return;
    }
    const member = await checkExistingSession();
    if (member) {
      openPortalForMember(member);
      return;
    }
    setAuthMode("login");
    loginModal.showModal();
  });
});

aiOpenLoginBtn.addEventListener("click", () => {
  openDrawerAfterLogin = true;
  setDrawerOpen(false);
  setAuthMode("login");
  loginModal.showModal();
});

aiFab.addEventListener("click", () => {
  setDrawerOpen(aiDrawer.hidden);
});

aiDrawerClose.addEventListener("click", () => {
  setDrawerOpen(false);
});

document.querySelector(".modal-close").addEventListener("click", () => loginModal.close());
document.querySelector(".portal-close").addEventListener("click", () => portalModal.close());
portalModal.addEventListener("close", () => syncWidgetMount());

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
  const show = passwordInput.type === "password";
  passwordInput.type = show ? "text" : "password";
  event.currentTarget.setAttribute("aria-label", show ? "Ocultar contraseña" : "Mostrar contraseña");
});

document.querySelector(".forgot").addEventListener("click", () => {
  formError.textContent =
    "Para restablecer tu clave o habilitar tu RUT, escribe a la directiva por WhatsApp al +56 9 8529 4170 o a sindicatogy@gmail.com.";
});

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const rut = rutInput.value.trim();
  const employeeCode = employeeCodeInput.value.trim();
  const password = passwordInput.value;
  const confirmPassword = confirmPasswordInput.value;
  const remember = Boolean(rememberInput?.checked);

  formError.textContent = "";
  authSubmit.disabled = true;

  try {
    const endpoint = authMode === "activate" ? "api/auth/activate" : "api/auth/login";
    const payload =
      authMode === "activate"
        ? { rut, employeeCode, password, confirmPassword, remember }
        : { rut, password, remember };

    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const result = await response.json();

    if (!response.ok) {
      if (result.code === "ACTIVATION_REQUIRED") {
        setAuthMode("activate");
      }
      formError.textContent = result.error || "No se pudo iniciar sesión.";
      return;
    }

    passwordInput.value = "";
    confirmPasswordInput.value = "";
    applyAuthenticatedMember(result.member);
    loginModal.close();

    if (openDrawerAfterLogin) {
      openDrawerAfterLogin = false;
      syncWidgetMount();
      setDrawerOpen(true);
    } else {
      openPortalForMember(result.member, "turnos");
    }
  } catch {
    formError.textContent = "No hay conexión con el servidor del portal. Intenta nuevamente.";
  } finally {
    authSubmit.disabled = false;
  }
});

document.querySelector("#logout").addEventListener("click", async () => {
  try {
    await fetch("api/auth/logout", { method: "POST" });
  } catch {
    // Ignore logout network error
  }
  applyAuthenticatedMember(null);
  setDrawerOpen(false);
  portalModal.close();
  syncWidgetMount();
  loginForm.reset();
  chatSession.history = [];
  chatSession.messages = [];
  chatSession.category = "all";
});

const portalTemplates = {
  turnos: `
    <h2>Rol de turnos anual</h2>
    <p class="portal-subtitle">Documento oficial disponible para socios acreditados</p>
    <div class="turnos-card">
      <div class="turnos-toolbar">
        <strong>Rol de turnos 2027 (Sistema 6x2)</strong>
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
    <p class="portal-subtitle">Información vigente exclusiva para socios acreditados</p>
    <div class="resource-grid">
      <article class="resource-card">
        <h3>Asesoría legal integral</h3>
        <p>Cobertura y orientación jurídica para socios y sus familias en áreas <strong>Laboral, Familia, Civil y Penal</strong>. Solicita hora por WhatsApp al <strong>+56 9 8529 4170</strong> (Lun–Vie 9:00 a 19:00 hrs).</p>
        <a href="https://wa.me/56985294170" target="_blank" rel="noopener">Solicitar orientación por WhatsApp ↗</a>
      </article>
      <article class="resource-card">
        <h3>Convenios y descuentos</h3>
        <ul class="resource-list">
          <li><strong>Servitruck (taller mecánico):</strong> 25% de descuento con convenio Goodyear (Av. Rodrigo de Araya 2880, Ñuñoa).</li>
          <li><strong>Farmacias:</strong> Convenios con crédito por planilla.</li>
          <li><strong>Funeraria y bienestar:</strong> Tarifas preferenciales en servicios funerarios y centros adheridos.</li>
        </ul>
      </article>
      <article class="resource-card">
        <h3>Préstamos de emergencia y ayudas</h3>
        <p>Préstamos de emergencia rápidos y ayudas económicas ante imprevistos familiares, además de los préstamos escolares establecidos en el contrato colectivo. Se gestionan directamente con la directiva.</p>
        <a href="https://wa.me/56985294170" target="_blank" rel="noopener">Consultar requisitos con directiva ↗</a>
      </article>
      <article class="resource-card">
        <h3>Beneficios del Contrato Colectivo 2025–2028</h3>
        <p>Incluye becas escolares, préstamo escolar reembolsable, aguinaldos de Fiestas Patrias y Navidad, bono de vacaciones y demás asignaciones vigentes según contrato.</p>
        <a href="assets/contrato-colectivo-2025-2028.pdf" target="_blank" rel="noopener">Abrir Contrato Colectivo PDF ↗</a>
      </article>
    </div>
    <p class="portal-ai-hint">¿Te quedaron dudas sobre montos exactos, fechas o requisitos? Haz clic en el <strong>logo animado del Asistente IA</strong> en la esquina inferior derecha.</p>
  `,
  comunicados: `
    <h2>Comunicados y actas</h2>
    <p class="portal-subtitle">Información oficial de la directiva sindical</p>
    <div class="resource-grid">
      <article class="resource-card">
        <h3>Contrato Colectivo 2025–2028</h3>
        <p>Texto vigente disponible para consulta directa y descarga en PDF exclusivo para socios acreditados.</p>
        <a href="assets/contrato-colectivo-2025-2028.pdf" target="_blank" rel="noopener">Abrir Contrato PDF ↗</a>
      </article>
      <article class="resource-card">
        <h3>Asambleas y citaciones</h3>
        <p>Las fechas, tablas y acuerdos de asambleas ordinarias y extraordinarias se difunden por los canales oficiales de la directiva (<strong>+56 9 8529 4170</strong> · <strong>sindicatogy@gmail.com</strong>).</p>
        <button type="button" class="resource-action" data-goto-section="contactos">Ver canales oficiales →</button>
      </article>
      <article class="resource-card">
        <h3>Charlas y actividades comunitarias</h3>
        <p>El sindicato organiza charlas mensuales sobre contingencia y desarrollo personal/profesional, torneos deportivos y eventos recreativos para socios y sus familias.</p>
        <a href="https://sindicatogoodyear.com/" target="_blank" rel="noopener">Ver noticias en sindicatogoodyear.com ↗</a>
      </article>
      <article class="resource-card">
        <h3>Rol de turnos 2027 (Sistema 6x2)</h3>
        <p>Calendario anual oficial listo para revisar en pantalla o descargar en PDF desde celular o computador.</p>
        <button type="button" class="resource-action" data-goto-section="turnos">Ir a Rol de turnos →</button>
      </article>
    </div>
    <p class="portal-ai-hint">¿Buscas un tema puntual dentro del contrato o del sindicato? Consúltalo en el <strong>Asistente IA</strong> en la esquina inferior derecha.</p>
  `,
  contactos: `
    <h2>Directorio de contactos</h2>
    <p class="portal-subtitle">Canales oficiales verificados del sindicato (Lunes a viernes 9:00 a 19:00 hrs)</p>
    <div class="resource-grid">
      <article class="resource-card">
        <h3>Directiva sindical (WhatsApp)</h3>
        <p>Presidente Juan Carlos Lorca · Atención directa para orientación gremial, beneficios y asesoría legal.</p>
        <a href="https://wa.me/56985294170" target="_blank" rel="noopener">WhatsApp +56 9 8529 4170 ↗</a>
      </article>
      <article class="resource-card">
        <h3>Correo de la directiva</h3>
        <p>Canal de correo oficial publicado en sindicatogoodyear.com para consultas y gestiones de socios.</p>
        <a href="mailto:sindicatogy@gmail.com">sindicatogy@gmail.com →</a>
      </article>
      <article class="resource-card">
        <h3>Sede sindical (Maipú)</h3>
        <p>Referencia Av. Pajarito, Maipú. Confirma horario y atención presencial por WhatsApp antes de acudir.</p>
        <a href="tel:+56985294170">Llamar +56 9 8529 4170 →</a>
      </article>
      <article class="resource-card">
        <h3>Sitio web sindical</h3>
        <p>Información general, convenios, actividades deportivas, familiares y charlas del sindicato.</p>
        <a href="https://sindicatogoodyear.com/" target="_blank" rel="noopener">Ir a sindicatogoodyear.com ↗</a>
      </article>
    </div>
  `,
  admin: `
    <h2>Gestión de socios</h2>
    <p class="portal-subtitle">Habilita socios con su RUT, código interno Goodyear, nombre y apellido.</p>
    <div class="admin-grid">
      <form class="admin-card" id="admin-add-form">
        <h3>Agregar socio individual</h3>
        <label>
          RUT chileno
          <input id="admin-rut" type="text" placeholder="12.345.678-9" required />
        </label>
        <label>
          Código interno GY
          <input id="admin-code" type="text" placeholder="Ej. ac12345" required />
        </label>
        <div class="admin-name-row">
          <label>
            Nombre
            <input id="admin-first-name" type="text" placeholder="Ej. Juan" required />
          </label>
          <label>
            Apellido
            <input id="admin-last-name" type="text" placeholder="Ej. Pérez" required />
          </label>
        </div>
        <label>
          Rol
          <select id="admin-role">
            <option value="socio">Socio</option>
            <option value="admin">Directiva (Admin)</option>
          </select>
        </label>
        <button type="submit" class="admin-primary-btn">Guardar socio</button>
      </form>
      <form class="admin-card" id="admin-bulk-form">
        <h3>Carga masiva (desde Excel / CSV)</h3>
        <p class="admin-hint">Una persona por línea: <code>RUT, Código GY, Nombre, Apellido</code> (o <code>RUT, Código GY, Nombre Apellido</code>)</p>
        <textarea id="admin-bulk-text" rows="6" placeholder="12.345.678-5, ac10201, María, Soto&#10;15.678.901-k, ac10202, Carlos, Muñoz" required></textarea>
        <button type="submit" class="admin-primary-btn">Importar socios</button>
      </form>
    </div>
    <p class="admin-feedback" id="admin-feedback" role="status"></p>
    <div class="admin-table-wrap">
      <table class="admin-table">
        <thead>
          <tr>
            <th>Nombre y apellido</th>
            <th>RUT</th>
            <th>Código GY</th>
            <th>Estado</th>
            <th>Clave</th>
            <th>Acciones</th>
          </tr>
        </thead>
        <tbody id="admin-members-body">
          <tr><td colspan="6">Cargando padrón de socios...</td></tr>
        </tbody>
      </table>
    </div>
  `
};

function renderPortal(section) {
  const target =
    section === "admin" && currentMember?.role !== "admin"
      ? "turnos"
      : portalTemplates[section]
        ? section
        : "turnos";

  portalContent.innerHTML = portalTemplates[target];
  document.querySelectorAll(".portal-nav button").forEach((button) => {
    button.classList.toggle("active", button.dataset.section === target);
  });

  portalContent.querySelectorAll("[data-goto-section]").forEach((button) => {
    button.addEventListener("click", () => renderPortal(button.dataset.gotoSection));
  });

  if (target === "admin") {
    setupAdminPanel();
  }
}

document.querySelectorAll(".portal-nav button").forEach((button) => {
  button.addEventListener("click", () => renderPortal(button.dataset.section));
});

function formatAssistantHtml(text) {
  const escaped = escapeHtml(text);
  const lines = escaped.split(/\r?\n/);
  const parts = [];
  let inList = false;

  const formatInline = (line) =>
    line
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\[((?:ref\s*\d+(?:\s*,\s*)?)+)\]/gi, (_, group) =>
        [...group.matchAll(/\d+/g)]
          .map((m) => `<span class="chat-ref-badge">[${m[0]}]</span>`)
          .join("")
      );

  for (const rawLine of lines) {
    const bulletMatch = rawLine.match(/^\s*[-•*+]\s+(.+)$/);
    if (bulletMatch) {
      if (!inList) {
        parts.push("<ul>");
        inList = true;
      }
      parts.push(`<li>${formatInline(bulletMatch[1])}</li>`);
    } else {
      if (inList) {
        parts.push("</ul>");
        inList = false;
      }
      if (rawLine.trim()) {
        parts.push(`<p>${formatInline(rawLine)}</p>`);
      }
    }
  }
  if (inList) parts.push("</ul>");
  return parts.join("");
}

function buildSourceElements(container, result) {
  const sources = Array.isArray(result.sources) ? result.sources : [];
  const legacyPages = Array.isArray(result.pages) ? result.pages : [];

  if (sources.length) {
    const wrap = document.createElement("div");
    wrap.className = "answer-sources";
    const label = document.createElement("span");
    label.className = "answer-sources-label";
    label.textContent = "Fuentes consultadas:";
    wrap.appendChild(label);

    sources.forEach((source) => {
      const text = `[${source.ref}] ${source.title}${source.section ? ` · ${source.section}` : ""}`;
      if (source.href) {
        const link = document.createElement("a");
        link.className = "answer-source";
        link.href = source.href;
        link.target = "_blank";
        link.rel = "noopener";
        link.textContent = `${text} ↗`;
        wrap.appendChild(link);
      } else if (source.portalSection && portalTemplates[source.portalSection]) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "answer-source";
        btn.textContent = `${text} →`;
        btn.addEventListener("click", () => {
          if (currentMember) openPortalForMember(currentMember, source.portalSection);
        });
        wrap.appendChild(btn);
      } else {
        const badge = document.createElement("span");
        badge.className = "answer-source answer-source-static";
        badge.textContent = text;
        wrap.appendChild(badge);
      }
    });
    container.appendChild(wrap);
    return;
  }

  if (legacyPages.length) {
    const wrap = document.createElement("div");
    wrap.className = "answer-sources";
    const label = document.createElement("span");
    label.className = "answer-sources-label";
    label.textContent = "Páginas consultadas:";
    wrap.appendChild(label);
    legacyPages.forEach((page) => {
      const link = document.createElement("a");
      link.className = "answer-source";
      link.href = `assets/contrato-colectivo-2025-2028.pdf#page=${page}`;
      link.target = "_blank";
      link.rel = "noopener";
      link.textContent = `Página ${page} ↗`;
      wrap.appendChild(link);
    });
    container.appendChild(wrap);
  }
}

async function loadKnowledgeSummary() {
  if (!currentMember) return;
  try {
    const response = await fetch("api/knowledge");
    if (!response.ok) throw new Error();
    const data = await response.json();
    chatSession.knowledge = data;
    aiStatusEl.textContent = `En línea · ${data.totalDocuments} documentos oficiales`;
  } catch {
    aiStatusEl.textContent = "En línea · Documentos del sindicato";
  }
}

function appendMessageElement(entry) {
  const el = document.createElement("div");
  el.className = `chat-message ${entry.role}`;
  if (entry.role === "user") {
    el.textContent = entry.text;
  } else {
    el.innerHTML = formatAssistantHtml(entry.text);
    if (entry.sources || entry.pages) {
      buildSourceElements(el, entry);
    }
  }
  chatMessagesEl.appendChild(el);
  return el;
}

function renderStoredMessages() {
  chatMessagesEl.innerHTML = "";
  if (!chatSession.messages.length) {
    const greetingName = currentMember ? ` ${currentMember.fullName.split(" ")[0]}` : "";
    chatSession.messages.push({
      role: "assistant",
      text: `Hola${greetingName}. Soy el **Asistente IA del Sindicato N°1 Goodyear Chile**.\n\nPregúntame sobre el **contrato colectivo, becas, bonos, asesoría legal, convenios, rol de turnos, directiva o estatutos**.`
    });
  }
  chatSession.messages.forEach(appendMessageElement);
  chatQuickChipsEl.hidden = chatSession.messages.length > 1;
  chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;
}

function syncCategoryButtons() {
  chatCategoriesEl?.querySelectorAll("button").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.category === chatSession.category);
  });
}

async function submitQuestion(question) {
  if (chatBusy || !currentMember) return;
  chatBusy = true;
  aiFab.classList.add("thinking");
  aiDrawerAvatar?.classList.add("thinking");
  chatInput.disabled = true;
  chatForm.querySelector("button").disabled = true;

  if (!chatSession.messages.length) renderStoredMessages();
  const userEntry = { role: "user", text: question };
  chatSession.messages.push(userEntry);
  appendMessageElement(userEntry);
  chatQuickChipsEl.hidden = true;

  const thinking = document.createElement("div");
  thinking.className = "chat-message assistant typing";
  thinking.innerHTML = "<span></span><span></span><span></span>";
  chatMessagesEl.appendChild(thinking);
  chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;

  try {
    const response = await fetch("api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        question,
        history: chatSession.history.slice(-3),
        category: chatSession.category
      })
    });
    const result = await response.json();
    if (response.status === 401) {
      applyAuthenticatedMember(null);
      thinking.remove();
      setDrawerOpen(true);
      return;
    }
    if (!response.ok) {
      throw new Error(result.error || "No pude consultar Workers AI en este momento.");
    }

    const assistantEntry = {
      role: "assistant",
      text: result.answer,
      sources: result.sources || [],
      pages: result.pages || []
    };
    chatSession.messages.push(assistantEntry);
    thinking.className = "chat-message assistant";
    thinking.innerHTML = formatAssistantHtml(assistantEntry.text);
    buildSourceElements(thinking, assistantEntry);

    chatSession.history.push({ question, answer: result.answer.slice(0, 2000) });
    chatMessagesEl.scrollTo({
      top: Math.max(0, thinking.offsetTop - 12),
      behavior: "smooth"
    });
  } catch (error) {
    const errorText = error.message || "No pude consultar la base de conocimiento en este momento.";
    chatSession.messages.push({ role: "assistant", text: errorText });
    thinking.className = "chat-message assistant";
    thinking.textContent = errorText;
    chatMessagesEl.scrollTo({
      top: Math.max(0, thinking.offsetTop - 12),
      behavior: "smooth"
    });
  } finally {
    chatBusy = false;
    aiFab.classList.remove("thinking");
    aiDrawerAvatar?.classList.remove("thinking");
    chatInput.disabled = false;
    chatForm.querySelector("button").disabled = false;
    chatInput.focus();
  }
}

chatCategoriesEl?.querySelectorAll("button").forEach((button) => {
  button.addEventListener("click", () => {
    chatSession.category = button.dataset.category;
    syncCategoryButtons();
  });
});

chatClearBtn?.addEventListener("click", () => {
  if (chatBusy) return;
  chatSession.history = [];
  chatSession.messages = [];
  chatSession.category = "all";
  syncCategoryButtons();
  renderStoredMessages();
});

chatForm?.addEventListener("submit", (event) => {
  event.preventDefault();
  const question = chatInput.value.trim();
  if (!question) return;
  chatInput.value = "";
  submitQuestion(question);
});

chatQuickChipsEl?.querySelectorAll("[data-question]").forEach((button) => {
  button.addEventListener("click", () => submitQuestion(button.dataset.question));
});

function setupAdminPanel() {
  const addForm = document.querySelector("#admin-add-form");
  const bulkForm = document.querySelector("#admin-bulk-form");
  const feedback = document.querySelector("#admin-feedback");
  const tbody = document.querySelector("#admin-members-body");

  async function refreshMembers() {
    try {
      const response = await fetch("api/admin/members");
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "No se pudo cargar la lista.");
      const members = data.members || [];
      if (!members.length) {
        tbody.innerHTML = '<tr><td colspan="6">No hay socios cargados todavía.</td></tr>';
        return;
      }
      tbody.innerHTML = "";
      members.forEach((m) => {
        const tr = document.createElement("tr");
        const roleBadge = m.role === "admin" ? ' <span class="badge-admin">Admin</span>' : "";
        const statusBadge = m.active
          ? '<span class="badge-ok">Activo</span>'
          : '<span class="badge-off">Bloqueado</span>';
        const keyBadge = m.activated
          ? '<span class="badge-ok">Activada</span>'
          : '<span class="badge-warn">Pendiente</span>';
        tr.innerHTML = `
          <td><strong>${escapeHtml(m.fullName)}</strong>${roleBadge}</td>
          <td><code>${escapeHtml(formatRutDisplay(m.rut))}</code></td>
          <td><code>${escapeHtml(m.employeeCode || "—")}</code></td>
          <td>${statusBadge}</td>
          <td>${keyBadge}</td>
          <td class="admin-actions"></td>
        `;
        const actionsCell = tr.querySelector(".admin-actions");
        const toggleBtn = document.createElement("button");
        toggleBtn.type = "button";
        toggleBtn.textContent = m.active ? "Bloquear" : "Activar";
        toggleBtn.addEventListener("click", () => updateMember({ rut: m.rut, active: !m.active }));
        actionsCell.appendChild(toggleBtn);

        if (m.activated) {
          const resetBtn = document.createElement("button");
          resetBtn.type = "button";
          resetBtn.textContent = "Resetear clave";
          resetBtn.addEventListener("click", () => updateMember({ rut: m.rut, resetPassword: true }));
          actionsCell.appendChild(resetBtn);
        }
        tbody.appendChild(tr);
      });
    } catch (error) {
      tbody.innerHTML = `<tr><td colspan="6">${escapeHtml(error.message)}</td></tr>`;
    }
  }

  async function updateMember(payload) {
    feedback.textContent = "Guardando cambios...";
    try {
      const response = await fetch("api/admin/members", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "No se pudo actualizar.");
      feedback.textContent = payload.resetPassword
        ? "Clave reseteada. El socio podrá crear una nueva en 'Primera vez'."
        : "Estado del socio actualizado.";
      refreshMembers();
    } catch (error) {
      feedback.textContent = error.message;
    }
  }

  addForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const rut = document.querySelector("#admin-rut").value.trim();
    const employeeCode = document.querySelector("#admin-code").value.trim();
    const firstName = document.querySelector("#admin-first-name").value.trim();
    const lastName = document.querySelector("#admin-last-name").value.trim();
    const role = document.querySelector("#admin-role").value;
    feedback.textContent = "Guardando socio...";
    try {
      const response = await fetch("api/admin/members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rut, employeeCode, firstName, lastName, role })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Error al guardar socio.");
      addForm.reset();
      feedback.textContent = "Socio guardado correctamente.";
      refreshMembers();
    } catch (error) {
      feedback.textContent = error.message;
    }
  });

  bulkForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const raw = document.querySelector("#admin-bulk-text").value;
    const members = raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const parts = line.split(/[,;\t]+/).map((p) => p.trim()).filter(Boolean);
        return {
          rut: parts[0] || "",
          employeeCode: parts[1] || "",
          fullName: parts.slice(2).join(" ")
        };
      });
    feedback.textContent = "Importando socios...";
    try {
      const response = await fetch("api/admin/members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ members })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "No se pudo importar.");
      bulkForm.reset();
      const extra = result.invalid?.length ? ` (omitidos por formato: ${result.invalid.length})` : "";
      feedback.textContent = `Importación lista: ${result.added} socios agregados o actualizados${extra}.`;
      refreshMembers();
    } catch (error) {
      feedback.textContent = error.message;
    }
  });

  refreshMembers();
}

[...document.querySelectorAll("dialog")].forEach((dialog) => {
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
});

syncAssistantAuthState();
checkExistingSession();
