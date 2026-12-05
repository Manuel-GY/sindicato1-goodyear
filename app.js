const publicSite = document.querySelector("#public-site");
const portalView = document.querySelector("#portal-view");
const topbarShell = document.querySelector("#topbar-shell");
const mainNav = document.querySelector("#main-nav");
const menuToggle = document.querySelector(".menu-toggle");
const loginModal = document.querySelector("#login-modal");
const loginForm = document.querySelector("#login-form");
const portalContent = document.querySelector("#portal-content");
const portalMemberName = document.querySelector("#portal-member-name");
const portalAdminTab = document.querySelector("#portal-admin-tab");
const portalBackPublic = document.querySelector("#portal-back-public");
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
const aiDrawerExpand = document.querySelector("#ai-drawer-expand");
const aiFab = document.querySelector("#ai-fab");
const aiFabDot = document.querySelector("#ai-fab-dot");
const aiDrawerClose = document.querySelector("#ai-drawer-close");
const aiStatusEl = document.querySelector("#ai-status");
const chatClearBtn = document.querySelector("#chat-clear");
const chatCategoriesEl = document.querySelector("#chat-categories");
const chatMessagesEl = document.querySelector("#chat-messages");
const chatQuickChipsEl = document.querySelector("#ai-quick-chips");
const chatForm = document.querySelector("#chat-form");
const chatInput = document.querySelector("#chat-input");

let authMode = "login";
let currentMember = null;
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

function closeMobileNav() {
  mainNav.classList.remove("open");
  menuToggle.classList.remove("open");
  menuToggle.setAttribute("aria-expanded", "false");
}

// Sticky topbar shadow + active section scroll-spy
window.addEventListener(
  "scroll",
  () => {
    topbarShell?.classList.toggle("scrolled", window.scrollY > 12);
  },
  { passive: true }
);

const navLinks = [...document.querySelectorAll(".nav a[href^='#']")];
const observedSections = navLinks
  .map((link) => document.querySelector(link.getAttribute("href")))
  .filter(Boolean);

if ("IntersectionObserver" in window && observedSections.length) {
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const id = `#${entry.target.id}`;
        navLinks.forEach((link) => {
          link.classList.toggle("active", link.getAttribute("href") === id);
        });
      });
    },
    { rootMargin: "-30% 0px -55% 0px", threshold: 0.05 }
  );
  observedSections.forEach((sec) => observer.observe(sec));
}

menuToggle.addEventListener("click", (event) => {
  event.stopPropagation();
  const isOpen = mainNav.classList.toggle("open");
  menuToggle.classList.toggle("open", isOpen);
  menuToggle.setAttribute("aria-expanded", String(isOpen));
});

navLinks.forEach((link) => link.addEventListener("click", closeMobileNav));

document.addEventListener("click", (event) => {
  if (mainNav.classList.contains("open") && !mainNav.contains(event.target) && !menuToggle.contains(event.target)) {
    closeMobileNav();
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  if (mainNav.classList.contains("open")) {
    closeMobileNav();
    return;
  }
  if (!aiDrawer.hidden) {
    event.preventDefault();
    setDrawerOpen(false);
  }
});

function setAuthMode(mode) {
  authMode = mode === "activate" ? "activate" : "login";
  document.querySelectorAll("[data-auth-mode]").forEach((btn) => {
    const active = btn.dataset.authMode === authMode;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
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

function showPublicSite() {
  portalView.hidden = true;
  publicSite.hidden = false;
  window.scrollTo({ top: 0, behavior: "instant" });
}

function showPortalView(initialSection = "inicio") {
  publicSite.hidden = true;
  portalView.hidden = false;
  renderPortal(initialSection);
  window.scrollTo({ top: 0, behavior: "instant" });
}

function syncBodyScrollLock() {
  const mobileDrawerOpen = !aiDrawer.hidden && window.innerWidth <= 600;
  const locked = loginModal.open || mobileDrawerOpen;
  document.documentElement.classList.toggle("modal-open", locked);
  document.body.classList.toggle("modal-open", locked);
}

function openLoginModal(mode = "login") {
  setAuthMode(mode);
  if (!loginModal.open) loginModal.showModal();
  loginModal.scrollTop = 0;
  syncBodyScrollLock();
}

function setDrawerOpen(open) {
  aiDrawer.hidden = !open;
  aiFab.classList.toggle("open", open);
  aiFab.setAttribute("aria-expanded", String(open));
  syncBodyScrollLock();
  if (open && currentMember) {
    renderStoredMessages();
    if (!chatSession.knowledge) loadKnowledgeSummary();
    setTimeout(() => chatInput?.focus(), 60);
  }
}

function syncAssistantAuthState() {
  const loggedIn = Boolean(currentMember);
  aiWidgetRoot.hidden = !loggedIn;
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

function openPortalForMember(member, initialSection = "inicio") {
  applyAuthenticatedMember(member);
  if (loginModal.open) loginModal.close();
  showPortalView(initialSection);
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
    closeMobileNav();
    if (currentMember) {
      openPortalForMember(currentMember);
      return;
    }
    const member = await checkExistingSession();
    if (member) {
      openPortalForMember(member);
      return;
    }
    openLoginModal("login");
  });
});

aiFab.addEventListener("click", () => setDrawerOpen(aiDrawer.hidden));
aiDrawerClose.addEventListener("click", () => setDrawerOpen(false));
aiDrawerExpand?.addEventListener("click", () => {
  const expanded = aiDrawer.classList.toggle("expanded");
  aiDrawerExpand.setAttribute("aria-label", expanded ? "Reducir ventana" : "Ampliar ventana");
});

document.querySelector(".modal-close").addEventListener("click", () => loginModal.close());
loginModal.addEventListener("close", syncBodyScrollLock);
window.addEventListener("resize", syncBodyScrollLock, { passive: true });
portalBackPublic?.addEventListener("click", () => showPublicSite());

document.querySelector(".password-toggle").addEventListener("click", (event) => {
  const show = passwordInput.type === "password";
  passwordInput.type = show ? "text" : "password";
  event.currentTarget.setAttribute("aria-label", show ? "Ocultar contraseña" : "Mostrar contraseña");
});

document.querySelector(".forgot").addEventListener("click", () => {
  formError.textContent =
    "Para restablecer tu clave o habilitar tu RUT, escribe a la directiva al correo sindicatogy@gmail.com.";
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
    openPortalForMember(result.member, "inicio");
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
  showPublicSite();
  loginForm.reset();
  chatSession.history = [];
  chatSession.messages = [];
  chatSession.category = "all";
});

const portalTemplates = {
  inicio: () => {
    const firstName = currentMember ? escapeHtml(currentMember.fullName.split(" ")[0]) : "Socio";
    const adminCard =
      currentMember?.role === "admin"
        ? `
          <button type="button" class="dash-card dash-card-admin" data-goto-section="admin">
            <span class="dash-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24"><path d="M12 3l7 4v5c0 5-3 8-7 9-4-1-7-4-7-9V7l7-4Z"/><path d="M9 12l2 2 4-4"/></svg>
            </span>
            <div class="dash-body">
              <h3>Socios (Admin)</h3>
              <p>Habilita socios, carga nóminas desde Excel/CSV, edita nombres o resetea claves.</p>
            </div>
            <span class="dash-arrow">Abrir →</span>
          </button>
        `
        : "";
    return `
      <div class="portal-welcome">
        <div class="portal-welcome-copy">
          <p class="portal-kicker">Portal exclusivo de socios</p>
          <h1>Hola, ${firstName}.</h1>
          <p>Accede a tus documentos oficiales, beneficios vigentes y al Asistente IA del Sindicato Nacional N°1 Goodyear Chile.</p>
        </div>
        <div class="portal-welcome-actions">
          <button type="button" class="button button-primary" id="dash-open-ai">Abrir Asistente IA</button>
          <a class="button button-glass" href="assets/contrato-colectivo-2025-2028.pdf" target="_blank" rel="noopener">Contrato Colectivo PDF ↗</a>
        </div>
      </div>

      <div class="dash-grid">
        <button type="button" class="dash-card" data-goto-section="turnos">
          <span class="dash-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18"/></svg>
          </span>
          <div class="dash-body">
            <h3>Rol de turnos 2027</h3>
            <p>Consulta en pantalla o descarga el calendario oficial del Sistema 6x2.</p>
          </div>
          <span class="dash-arrow">Ver calendario →</span>
        </button>

        <a class="dash-card" href="assets/contrato-colectivo-2025-2028.pdf" target="_blank" rel="noopener">
          <span class="dash-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M6 3h9l3 3v15H6z"/><path d="M15 3v4h4M9 11h6M9 15h6"/></svg>
          </span>
          <div class="dash-body">
            <h3>Contrato Colectivo 2025–2028</h3>
            <p>Revisa el documento oficial completo con becas, aguinaldos, bonos y condiciones.</p>
          </div>
          <span class="dash-arrow">Abrir PDF ↗</span>
        </a>

        <button type="button" class="dash-card" data-goto-section="beneficios">
          <span class="dash-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M20 12v7H4v-7M2 8h20v4H2zM12 8v11"/></svg>
          </span>
          <div class="dash-body">
            <h3>Beneficios y convenios</h3>
            <p>Asesoría legal integral, Servitruck (25%), farmacias, funeraria y préstamos de emergencia.</p>
          </div>
          <span class="dash-arrow">Ver beneficios →</span>
        </button>

        <button type="button" class="dash-card" data-goto-section="comunicados">
          <span class="dash-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M4 4h16v12H8l-4 4V4Z"/></svg>
          </span>
          <div class="dash-body">
            <h3>Comunicados y actividades</h3>
            <p>Asambleas, citaciones, charlas mensuales, torneos deportivos y actividades familiares.</p>
          </div>
          <span class="dash-arrow">Ver comunicados →</span>
        </button>

        <button type="button" class="dash-card" data-goto-section="contactos">
          <span class="dash-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>
          </span>
          <div class="dash-body">
            <h3>Directiva y contactos</h3>
            <p>Correo oficial sindicatogy@gmail.com, horario de atención y orientación gremial.</p>
          </div>
          <span class="dash-arrow">Ver contactos →</span>
        </button>

        <button type="button" class="dash-card" data-goto-section="cuenta">
          <span class="dash-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>
          </span>
          <div class="dash-body">
            <h3>Mi cuenta</h3>
            <p>Revisa tu perfil acreditado y cambia tu contraseña cuando lo necesites.</p>
          </div>
          <span class="dash-arrow">Gestionar →</span>
        </button>

        ${adminCard}
      </div>
    `;
  },
  turnos: `
    <div class="portal-section-head">
      <div>
        <button type="button" class="portal-back-link" data-goto-section="inicio">← Volver al inicio</button>
        <h2>Rol de turnos anual</h2>
        <p class="portal-subtitle">Documento oficial disponible para socios acreditados</p>
      </div>
      <a class="turnos-download-btn" href="assets/rol-turnos-2027.pdf" target="_blank" rel="noopener">Abrir / descargar PDF ↗</a>
    </div>
    <div class="turnos-card">
      <iframe
        title="Rol de turnos 2027"
        src="assets/rol-turnos-2027.pdf#view=FitH"
        class="turnos-iframe"
      ></iframe>
    </div>
    <p class="portal-ai-hint">Si estás desde celular y prefieres verlo a pantalla completa, usa <strong>Abrir / descargar PDF ↗</strong>.</p>
  `,
  beneficios: `
    <button type="button" class="portal-back-link" data-goto-section="inicio">← Volver al inicio</button>
    <h2>Beneficios y convenios</h2>
    <p class="portal-subtitle">Información vigente exclusiva para socios acreditados</p>
    <div class="resource-grid">
      <article class="resource-card">
        <h3>Asesoría legal integral</h3>
        <p>Cobertura y orientación jurídica para socios y sus familias en áreas <strong>Laboral, Familia, Civil y Penal</strong>. Solicita hora escribiendo a <strong>sindicatogy@gmail.com</strong> (Lun–Vie 9:00 a 19:00 hrs).</p>
        <a href="mailto:sindicatogy@gmail.com?subject=Consulta%20Asesor%C3%ADa%20Legal">Solicitar orientación por correo →</a>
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
        <a href="mailto:sindicatogy@gmail.com?subject=Consulta%20Pr%C3%A9stamo%20de%20Emergencia">Consultar requisitos por correo →</a>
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
    <button type="button" class="portal-back-link" data-goto-section="inicio">← Volver al inicio</button>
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
        <p>Las fechas, tablas y acuerdos de asambleas ordinarias y extraordinarias se difunden a través de la directiva sindical (<strong>sindicatogy@gmail.com</strong>).</p>
        <button type="button" class="resource-action" data-goto-section="contactos">Ver canales oficiales →</button>
      </article>
      <article class="resource-card">
        <h3>Charlas y actividades comunitarias</h3>
        <p>El sindicato organiza charlas mensuales sobre contingencia y desarrollo personal/profesional, torneos deportivos y eventos recreativos para socios y sus familias.</p>
        <a href="mailto:sindicatogy@gmail.com?subject=Consulta%20Actividades%20y%20Charlas">Consultar próximas fechas por correo →</a>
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
    <button type="button" class="portal-back-link" data-goto-section="inicio">← Volver al inicio</button>
    <h2>Directiva y canales de contacto</h2>
    <p class="portal-subtitle">Representación vigente y canales oficiales del sindicato (Lunes a viernes 9:00 a 19:00 hrs)</p>
    <div class="resource-grid">
      <article class="resource-card">
        <h3>Directiva vigente</h3>
        <ul class="resource-list">
          <li><strong>Presidente:</strong> Juan Carlos Lorca Candia</li>
          <li><strong>Tesorero:</strong> Claudio Antonio Segovia Gómez</li>
          <li><strong>Secretario:</strong> Wladimir Alejandro Bustos Ríos</li>
          <li><strong>Primer Director:</strong> Manuel Huerta</li>
          <li><strong>Segundo Director:</strong> Carlos Silva</li>
        </ul>
      </article>
      <article class="resource-card">
        <h3>Correo oficial del sindicato</h3>
        <p>Canal directo de la directiva para orientación gremial, beneficios, consultas y documentación de socios.</p>
        <a href="mailto:sindicatogy@gmail.com">sindicatogy@gmail.com →</a>
      </article>
      <article class="resource-card">
        <h3>Asesoría legal y orientación</h3>
        <p>Apoyo jurídico para socios y familias en áreas Laboral, Familia, Civil y Penal coordinado con la directiva.</p>
        <a href="mailto:sindicatogy@gmail.com?subject=Solicitud%20Asesor%C3%ADa%20Legal">Solicitar hora por correo →</a>
      </article>
      <article class="resource-card">
        <h3>Sede sindical y trámites RRHH</h3>
        <p>Referencia sede en Av. Pajarito, Maipú (coordinar visita vía correo). Liquidaciones y licencias médicas se gestionan en RRHH de planta.</p>
        <a href="mailto:sindicatogy@gmail.com?subject=Coordinar%20Atenci%C3%B3n%20Presencial">Coordinar por correo →</a>
      </article>
    </div>
  `,
  cuenta: `
    <button type="button" class="portal-back-link" data-goto-section="inicio">← Volver al inicio</button>
    <h2>Mi cuenta</h2>
    <p class="portal-subtitle">Datos de tu perfil acreditado y cambio de contraseña</p>
    <div class="admin-grid">
      <div class="admin-card">
        <h3>Perfil de socio</h3>
        <p class="account-meta"><strong>Nombre:</strong> <span id="account-name">—</span></p>
        <p class="account-meta"><strong>RUT:</strong> <code id="account-rut">—</code></p>
        <p class="account-meta"><strong>Rol:</strong> <span id="account-role">—</span></p>
        <p class="admin-hint">Si necesitas corregir tus datos de registro, escribe a la directiva al correo sindicatogy@gmail.com.</p>
      </div>
      <form class="admin-card" id="change-password-form">
        <h3>Cambiar contraseña</h3>
        <label>
          Contraseña actual
          <input id="cp-current" type="password" autocomplete="current-password" required />
        </label>
        <label>
          Nueva contraseña (mínimo 6 caracteres)
          <input id="cp-new" type="password" autocomplete="new-password" minlength="6" required />
        </label>
        <label>
          Confirmar nueva contraseña
          <input id="cp-confirm" type="password" autocomplete="new-password" minlength="6" required />
        </label>
        <p class="admin-feedback" id="cp-feedback" role="status"></p>
        <button type="submit" class="admin-primary-btn">Actualizar contraseña</button>
      </form>
    </div>
  `,
  admin: `
    <button type="button" class="portal-back-link" data-goto-section="inicio">← Volver al inicio</button>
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
        <p class="admin-hint">Sube un archivo <code>.csv</code> o pega filas desde Excel: <code>RUT, Código GY, Nombre, Apellido</code></p>
        <label class="admin-file-label">
          Cargar archivo CSV (opcional)
          <input id="admin-csv-file" type="file" accept=".csv,.txt" />
        </label>
        <textarea id="admin-bulk-text" rows="5" placeholder="12.345.678-5, ac10201, María, Soto&#10;15.678.901-k, ac10202, Carlos, Muñoz" required></textarea>
        <button type="submit" class="admin-primary-btn">Importar socios</button>
      </form>
    </div>
    <div class="admin-toolbar">
      <input id="admin-search" type="search" placeholder="Buscar socio por nombre, RUT o código GY..." aria-label="Buscar socio" />
      <span class="admin-stats" id="admin-stats"></span>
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
      ? "inicio"
      : portalTemplates[section]
        ? section
        : "inicio";

  const tpl = portalTemplates[target];
  portalContent.innerHTML = typeof tpl === "function" ? tpl() : tpl;
  window.scrollTo({ top: 0, behavior: "instant" });

  document.querySelectorAll(".portal-nav button").forEach((button) => {
    button.classList.toggle("active", button.dataset.section === target);
  });

  portalContent.querySelectorAll("[data-goto-section]").forEach((button) => {
    button.addEventListener("click", () => renderPortal(button.dataset.gotoSection));
  });

  portalContent.querySelector("#dash-open-ai")?.addEventListener("click", () => {
    setDrawerOpen(true);
  });

  if (target === "cuenta") {
    setupAccountPanel();
  } else if (target === "admin") {
    setupAdminPanel();
  }
}

document.querySelectorAll("#portal-nav button, .portal-brand-btn").forEach((button) => {
  button.addEventListener("click", () => renderPortal(button.dataset.section));
});

function setupAccountPanel() {
  if (currentMember) {
    document.querySelector("#account-name").textContent = currentMember.fullName;
    document.querySelector("#account-rut").textContent = formatRutDisplay(currentMember.rut);
    document.querySelector("#account-role").textContent =
      currentMember.role === "admin" ? "Directiva (Administrador)" : "Socio acreditado";
  }
  const form = document.querySelector("#change-password-form");
  const feedback = document.querySelector("#cp-feedback");
  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const currentPassword = document.querySelector("#cp-current").value;
    const newPassword = document.querySelector("#cp-new").value;
    const confirmPassword = document.querySelector("#cp-confirm").value;
    feedback.textContent = "Actualizando contraseña...";
    try {
      const response = await fetch("api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "No se pudo cambiar la contraseña.");
      form.reset();
      feedback.textContent = "Contraseña actualizada correctamente.";
    } catch (error) {
      feedback.textContent = error.message;
    }
  });
}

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

function attachMessageTools(container, entry, isLast) {
  if (entry.role !== "assistant" || entry.isWelcome) return;

  const tools = document.createElement("div");
  tools.className = "msg-tools";
  const copyBtn = document.createElement("button");
  copyBtn.type = "button";
  copyBtn.className = "msg-copy-btn";
  copyBtn.textContent = "Copiar respuesta";
  copyBtn.addEventListener("click", async () => {
    try {
      const plain = entry.text.replace(/\*\*/g, "").replace(/\[ref\s*\d+\]/gi, "").trim();
      await navigator.clipboard.writeText(plain);
      copyBtn.textContent = "Copiado ✓";
      setTimeout(() => {
        copyBtn.textContent = "Copiar respuesta";
      }, 1800);
    } catch {
      copyBtn.textContent = "No disponible";
    }
  });
  tools.appendChild(copyBtn);
  container.appendChild(tools);

  if (isLast && Array.isArray(entry.followups) && entry.followups.length) {
    const followWrap = document.createElement("div");
    followWrap.className = "chat-followups";
    entry.followups.forEach((q) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.textContent = q;
      chip.addEventListener("click", () => submitQuestion(q));
      followWrap.appendChild(chip);
    });
    chatMessagesEl.appendChild(followWrap);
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

function appendMessageElement(entry, isLast = false) {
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
  attachMessageTools(el, entry, isLast);
  return el;
}

function renderStoredMessages() {
  chatMessagesEl.innerHTML = "";
  if (!chatSession.messages.length) {
    const greetingName = currentMember ? ` ${currentMember.fullName.split(" ")[0]}` : "";
    chatSession.messages.push({
      role: "assistant",
      isWelcome: true,
      text: `Hola${greetingName}. Soy el **Asistente IA del Sindicato N°1 Goodyear Chile**.\n\nPregúntame sobre el **contrato colectivo, becas, bonos, asesoría legal, convenios, rol de turnos, directiva o estatutos**.`
    });
  }
  chatSession.messages.forEach((entry, idx) =>
    appendMessageElement(entry, idx === chatSession.messages.length - 1)
  );
  chatQuickChipsEl.hidden = chatSession.messages.length > 1;
  chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;
}

function syncCategoryButtons() {
  chatCategoriesEl?.querySelectorAll("button").forEach((btn) => {
    const active = btn.dataset.category === chatSession.category;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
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
  chatMessagesEl.querySelectorAll(".chat-followups").forEach((el) => el.remove());

  const userEntry = { role: "user", text: question };
  chatSession.messages.push(userEntry);
  appendMessageElement(userEntry);
  chatQuickChipsEl.hidden = true;

  const thinking = document.createElement("div");
  thinking.className = "chat-message assistant typing";
  thinking.innerHTML =
    '<span class="typing-dots"><i></i><i></i><i></i></span><small>Consultando documentos...</small>';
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
      return;
    }
    if (!response.ok) {
      throw new Error(result.error || "No pude consultar la base de conocimiento en este momento.");
    }

    const assistantEntry = {
      role: "assistant",
      text: result.answer,
      sources: result.sources || [],
      pages: result.pages || [],
      followups: result.followups || []
    };
    chatSession.messages.push(assistantEntry);
    thinking.className = "chat-message assistant";
    thinking.innerHTML = formatAssistantHtml(assistantEntry.text);
    buildSourceElements(thinking, assistantEntry);
    attachMessageTools(thinking, assistantEntry, true);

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
  const searchInput = document.querySelector("#admin-search");
  const statsEl = document.querySelector("#admin-stats");
  const feedback = document.querySelector("#admin-feedback");
  const tbody = document.querySelector("#admin-members-body");
  let allMembers = [];

  function renderMembersTable() {
    const query = (searchInput?.value || "").trim().toLowerCase();
    const filtered = query
      ? allMembers.filter((m) =>
          `${m.fullName} ${m.rut} ${formatRutDisplay(m.rut)} ${m.employeeCode}`
            .toLowerCase()
            .includes(query)
        )
      : allMembers;

    const activeCount = allMembers.filter((m) => m.active).length;
    const activatedCount = allMembers.filter((m) => m.activated).length;
    if (statsEl) {
      statsEl.textContent = `${allMembers.length} socios · ${activeCount} activos · ${activatedCount} activados`;
    }

    if (!filtered.length) {
      tbody.innerHTML = '<tr><td colspan="6">No se encontraron socios con ese filtro.</td></tr>';
      return;
    }

    tbody.innerHTML = "";
    filtered.forEach((m) => {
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

      const editNameBtn = document.createElement("button");
      editNameBtn.type = "button";
      editNameBtn.textContent = "Editar nombre";
      editNameBtn.addEventListener("click", () => {
        const nextName = window.prompt("Nuevo nombre y apellido:", m.fullName);
        if (nextName && nextName.trim() !== m.fullName) {
          updateMember({ rut: m.rut, fullName: nextName.trim() });
        }
      });
      actionsCell.appendChild(editNameBtn);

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

      if (!currentMember || m.rut !== currentMember.rut) {
        const deleteBtn = document.createElement("button");
        deleteBtn.type = "button";
        deleteBtn.className = "admin-btn-danger";
        deleteBtn.textContent = "Eliminar";
        deleteBtn.addEventListener("click", () => {
          if (window.confirm(`¿Eliminar permanentemente a ${m.fullName} (${formatRutDisplay(m.rut)})?`)) {
            deleteMember(m.rut);
          }
        });
        actionsCell.appendChild(deleteBtn);
      }
      tbody.appendChild(tr);
    });
  }

  async function refreshMembers() {
    try {
      const response = await fetch("api/admin/members");
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "No se pudo cargar la lista.");
      allMembers = data.members || [];
      renderMembersTable();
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
      if (payload.fullName && currentMember && payload.rut === currentMember.rut) {
        applyAuthenticatedMember({ ...currentMember, fullName: payload.fullName });
      }
      feedback.textContent = payload.resetPassword
        ? "Clave reseteada. El socio podrá crear una nueva en 'Primera vez'."
        : payload.fullName
          ? "Nombre actualizado correctamente."
          : "Estado del socio actualizado.";
      refreshMembers();
    } catch (error) {
      feedback.textContent = error.message;
    }
  }

  async function deleteMember(rut) {
    feedback.textContent = "Eliminando socio...";
    try {
      const response = await fetch("api/admin/members", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rut })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "No se pudo eliminar.");
      feedback.textContent = "Socio eliminado correctamente.";
      refreshMembers();
    } catch (error) {
      feedback.textContent = error.message;
    }
  }

  searchInput?.addEventListener("input", renderMembersTable);

  const csvFileInput = document.querySelector("#admin-csv-file");
  const bulkTextarea = document.querySelector("#admin-bulk-text");
  csvFileInput?.addEventListener("change", async () => {
    const file = csvFileInput.files?.[0];
    if (!file) return;
    const text = await file.text();
    bulkTextarea.value = text.trim();
    const lines = text.split(/\r?\n/).filter((l) => l.trim()).length;
    feedback.textContent = `Archivo "${file.name}" cargado (${lines} líneas). Presiona "Importar socios" para guardar.`;
  });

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
      .map((line) => line.replace(/^\uFEFF/, "").trim())
      .filter(Boolean)
      .filter((line, idx) => !(idx === 0 && /rut/i.test(line) && /(nombre|codigo|código)/i.test(line)))
      .map((line) => {
        const parts = line
          .split(/[,;\t]+/)
          .map((p) => p.replace(/^["']|["']$/g, "").trim())
          .filter(Boolean);
        return {
          rut: parts[0] || "",
          employeeCode: parts[1] || "",
          fullName: parts.slice(2).join(" ")
        };
      });

    if (!members.length) {
      feedback.textContent = "No se detectaron filas válidas para importar.";
      return;
    }

    let totalAdded = 0;
    const allInvalid = [];
    const batchSize = 250;

    try {
      for (let i = 0; i < members.length; i += batchSize) {
        const slice = members.slice(i, i + batchSize);
        feedback.textContent = `Importando socios (${Math.min(i + slice.length, members.length)} / ${members.length})...`;
        const response = await fetch("api/admin/members", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ members: slice })
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "No se pudo importar el lote.");
        totalAdded += result.added || 0;
        if (Array.isArray(result.invalid)) allInvalid.push(...result.invalid);
      }
      bulkForm.reset();
      const extra = allInvalid.length
        ? ` · Omitidos por formato (${allInvalid.length}): ${allInvalid.slice(0, 5).join(", ")}`
        : "";
      feedback.textContent = `Importación completada: ${totalAdded} socios agregados o actualizados${extra}.`;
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
