# Sindicato Nacional N°1 Goodyear Chile — Portal 100% Cloudflare

Portal institucional y **Portal de socios** funcionando 100% sobre **Cloudflare** (sin servicios externos ni tarjetas requeridas):
- **Cloudflare Workers + Assets:** sitio web y API en un solo servicio.
- **Cloudflare Workers AI (`@cf/meta/llama-3.3-70b-instruct-fp8-fast`):** Asistente IA multi-documento flotante (con logo oficial animado), visible solo al iniciar sesión.
- **Cloudflare D1 (`sindicato1-db`):** autenticación real de socios con **RUT chileno + código interno Goodyear + contraseña** (PBKDF2-SHA256), sesiones con cookie `HttpOnly`, **Canal de Denuncias, Sugerencias y Mejoras** (con opción anónima y código de seguimiento), **Gestor de Noticias y Comunicados** (con adjuntos y publicación directa desde el panel de la directiva, integrados automáticamente al Asistente IA) y almacenamiento privado de `knowledge-index.json` y PDFs oficiales. *(También admite R2 opcional si se vincula `DOCUMENTS`).*

---

## Cómo actualizar documentos e información de la IA

1. **Información general editable:** edita o agrega archivos `.md`, `.txt` o `.json` en `knowledge/`.
2. **PDFs privados:** copia tus PDFs en `assets/` (ignorado por Git).
3. **Reindexa todo:**
   ```bash
   node scripts/build-knowledge.mjs
   ```
4. **Sube el índice y los PDFs a Cloudflare D1 en producción:**
   ```bash
   node scripts/sync-docs-d1.mjs --remote
   ```
   *(Para entorno local usa `node scripts/sync-docs-d1.mjs --local`).*

---

## Despliegue en producción

El repositorio está conectado a **Cloudflare Workers** (`sindicato1-goodyear`), por lo que cada `git push` compila (`npm run build`) y despliega automáticamente.

Comandos útiles para administración en la nube:
- Aplicar nuevas migraciones D1: `npx wrangler d1 migrations apply sindicato1-db --remote`
- Crear o actualizar un admin/socio por consola: `node scripts/seed-member.mjs <RUT> <CODIGO_GY> "<Nombre Apellido>" --remote`
- Sincronizar base de conocimiento y PDFs a la nube: `node scripts/sync-docs-d1.mjs --remote`
- Ejecutar pruebas locales: `node --test cloudflare/worker.test.mjs`
