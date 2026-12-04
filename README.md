# Sindicato Nacional N°1 Goodyear Chile — Portal 100% Cloudflare

Portal institucional y **Portal de socios** funcionando completamente sobre **Cloudflare**:
- **Cloudflare Workers + Assets:** sitio web y API en un solo servicio.
- **Cloudflare Workers AI (`@cf/meta/llama-3.3-70b-instruct-fp8-fast`):** Asistente IA multi-documento dentro del portal.
- **Cloudflare D1:** autenticación real de socios con **RUT chileno + contraseña** (PBKDF2-SHA256), sesiones con cookie `HttpOnly` y panel de administración para la directiva.
- **Cloudflare R2 (`DOCUMENTS`):** almacenamiento privado para `knowledge-index.json` y los PDFs oficiales (contrato colectivo, rol de turnos, estatutos).

---

## Cómo actualizar la información de la IA

1. **Información general editable:** edita o agrega archivos `.md`, `.txt` o `.json` en `knowledge/`.
2. **PDFs privados:** copia tus PDFs en `assets/` (ignorado por Git).
3. **Reindexa todo:**
   ```bash
   node scripts/build-knowledge.mjs
   ```
4. **Sube el índice y PDFs a Cloudflare R2:**
   - En local: `node scripts/sync-r2.mjs --local`
   - En producción (nube): `node scripts/sync-r2.mjs --remote`

---

## Prueba local completa (Workers + D1 + R2 + Workers AI)

1. Genera el sitio público y el índice de conocimiento:
   ```bash
   node scripts/build-knowledge.mjs
   node build-public.mjs
   ```
2. Aplica las tablas en D1 local, crea un administrador de prueba y sube tus documentos a R2 local:
   ```bash
   npx wrangler d1 migrations apply sindicato1-db --local
   node scripts/seed-member.mjs 11.111.111-1 gy00001 "Directiva Admin" admin2026
   node scripts/sync-r2.mjs --local
   ```
3. Inicia el portal completo en `http://127.0.0.1:8787`:
   ```bash
   npx wrangler dev
   ```
   *(En redes corporativas de Windows con certificado raíz propio, usa `NODE_OPTIONS=--use-system-ca`).*

---

## Publicación en producción (100% Cloudflare)

1. Inicia sesión en Wrangler con todos los permisos (Workers, D1, R2, AI):
   ```bash
   npx wrangler login
   ```
2. Crea la base de datos D1 y el bucket R2 (solo una vez):
   ```bash
   npx wrangler d1 create sindicato1-db
   npx wrangler r2 bucket create sindicato1-documents
   ```
   Copia el `database_id` que entregue `d1 create` y pégalo en `wrangler.jsonc`.
3. Aplica las migraciones y crea el primer usuario administrador en producción:
   ```bash
   npx wrangler d1 migrations apply sindicato1-db --remote
   node scripts/seed-member.mjs <TU_RUT> <TU_CODIGO_GY> "<Tu Nombre>" --remote
   ```
   *(Luego entras al sitio en **Acceso socios → Primera vez** con tu RUT + código interno GY para crear tu clave y desde **Socios (Admin)** cargas el resto del padrón con formato `RUT, Código GY, Nombre completo`).*
4. Sube el índice de conocimiento y los PDFs privados a R2 en la nube:
   ```bash
   node scripts/build-knowledge.mjs
   node scripts/sync-r2.mjs --remote
   ```
5. Genera `public/` y publica el sitio en internet:
   ```bash
   node build-public.mjs
   npx wrangler deploy
   ```
