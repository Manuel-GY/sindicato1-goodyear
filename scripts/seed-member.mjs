import { execFileSync } from "node:child_process";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  hashPassword,
  isValidEmployeeCode,
  isValidRut,
  normalizeEmployeeCode,
  normalizeRut
} from "../cloudflare/auth.mjs";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const args = process.argv.slice(2);
const isRemote = args.includes("--remote");
const positional = args.filter((a) => !a.startsWith("--"));

const rutInput = positional[0] || "11.111.111-1";
const codeInput = positional[1] || "gy00001";
const fullName = positional[2] || "Directiva Admin";
const password = positional[3] || "";
const role = args.includes("--socio") ? "socio" : "admin";

const rut = normalizeRut(rutInput);
const employeeCode = normalizeEmployeeCode(codeInput);

if (!isValidRut(rut)) {
  console.error(`RUT inválido: ${rutInput}`);
  process.exit(1);
}
if (!isValidEmployeeCode(employeeCode)) {
  console.error(`Código interno GY inválido: ${codeInput}`);
  process.exit(1);
}

const passwordHash = password ? await hashPassword(password) : null;
const esc = (val) => String(val).replaceAll("'", "''");
const sql = `INSERT INTO members (rut, employee_code, full_name, role, active, password_hash)
VALUES ('${esc(rut)}', '${esc(employeeCode)}', '${esc(fullName)}', '${role}', 1, ${passwordHash ? `'${esc(passwordHash)}'` : "NULL"})
ON CONFLICT(rut) DO UPDATE SET
  employee_code = excluded.employee_code,
  full_name = excluded.full_name,
  role = excluded.role,
  active = 1,
  password_hash = COALESCE(excluded.password_hash, members.password_hash),
  updated_at = datetime('now');
`;

const wranglerScript = join(root, "node_modules", "wrangler", "bin", "wrangler.js");
const tmpSql = join(root, "data", ".tmp-seed.sql");

await mkdir(join(root, "data"), { recursive: true });
await writeFile(tmpSql, sql, "utf8");

try {
  execFileSync(
    process.execPath,
    [wranglerScript, "d1", "execute", "sindicato1-db", isRemote ? "--remote" : "--local", "--file", tmpSql],
    {
      cwd: root,
      stdio: "inherit",
      env: {
        ...process.env,
        NODE_OPTIONS: [process.env.NODE_OPTIONS, "--use-system-ca"].filter(Boolean).join(" ")
      }
    }
  );
} finally {
  await unlink(tmpSql).catch(() => {});
}

console.log(
  `Usuario ${rut} (código=${employeeCode}, ${fullName}, rol=${role}) listo en D1 (${isRemote ? "nube" : "local"})${password ? " con contraseña configurada" : " (pendiente de activar en 'Primera vez')"}.`
);
