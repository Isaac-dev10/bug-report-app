#!/usr/bin/env node
/**
 * Fetch all units, hierarchy, and users from TMS test server.
 * Writes passwd.md (human) + passwd.json (machine) on every run.
 *
 * Usage:
 *   node fetch-auth-data.mjs
 *   node fetch-auth-data.mjs --base http://192.168.40.169:89 --password P@ssw0rd
 *   node fetch-auth-data.mjs --admin superadmin --no-verify
 *   node fetch-auth-data.mjs --out-md passwd.md --out-json passwd.json
 *
 * Env overrides: TMS_BASE, TMS_FRONTEND, TMS_ADMIN, TMS_PASSWORD
 * Defaults: base :89, frontend :88, admin superadmin, password P@ssw0rd
 * Outputs default to passwd.md + passwd.json in this folder (..).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import http from "node:http";

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const has = (name) => args.includes(name);

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const BASE = opt("--base", process.env.TMS_BASE || "http://192.168.40.169:89").replace(/\/$/, "");
const FRONT = opt("--frontend", process.env.TMS_FRONTEND || "http://192.168.40.169:88").replace(/\/$/, "");
const ADMIN = opt("--admin", process.env.TMS_ADMIN || "superadmin");
const PASSWORD = opt("--password", process.env.TMS_PASSWORD || "P@ssw0rd");
const HOST = opt("--host", process.env.TMS_HOST || "localhost");
const VERIFY = !has("--no-verify");
const OUT_MD = path.resolve(scriptDir, opt("--out-md", "passwd.md"));
const OUT_JSON = path.resolve(scriptDir, opt("--out-json", "passwd.json"));

function call(method, urlPath, { token, body } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(BASE + urlPath);
    const payload = body ? JSON.stringify(body) : null;
    const req = http.request(
      {
        hostname: u.hostname,
        port: u.port || 80,
        path: u.pathname + u.search,
        method,
        headers: {
          ...(payload ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) } : {}),
          ...(HOST ? { Host: HOST } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      },
      (res) => {
        let text = "";
        res.setEncoding("utf8");
        res.on("data", (c) => (text += c));
        res.on("end", () => {
          let json = null;
          try { json = JSON.parse(text); } catch {}
          resolve({ status: res.statusCode, body: json, text });
        });
      }
    );
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}
const get = (token, p) => call("GET", p, { token });
const post = (p, body, token) => call("POST", p, { body, token });

function itemsOf(body) {
  if (Array.isArray(body)) return body;
  if (body && Array.isArray(body.items)) return body.items;
  if (body && Array.isArray(body.data)) return body.data;
  return [];
}
function totalOf(body) {
  if (body && typeof body.totalCount === "number") return body.totalCount;
  if (body && typeof body.total === "number") return body.total;
  return null;
}
function flattenTree(nodes, out = [], parentId = null, depth = 0) {
  if (!Array.isArray(nodes)) return out;
  for (const n of nodes) {
    const { children, ...rest } = n;
    out.push({ ...rest, parentId: rest.parentId ?? parentId, _depth: depth });
    if (Array.isArray(children)) flattenTree(children, out, n.id ?? null, depth + 1);
  }
  return out;
}
async function fetchPaged(token, makePath, label) {
  const all = [];
  for (let page = 1; page <= 200; page++) {
    const { status, body } = await get(token, makePath(page));
    if (status !== 200) throw new Error(`${label} page ${page} failed: HTTP ${status} ${JSON.stringify(body).slice(0, 300)}`);
    const items = itemsOf(body);
    all.push(...items);
    const total = totalOf(body);
    console.log(`  ${label} page ${page}: +${items.length} (total ${all.length}${total !== null ? "/" + total : ""})`);
    if (!items.length || (total !== null && all.length >= total) || items.length < 100) break;
  }
  return all;
}

console.log(`Backend      : ${BASE}`);
console.log(`Frontend     : ${FRONT}`);
console.log(`Admin        : ${ADMIN}  password=***  verifyLogins=${VERIFY}\n`);

const login = await post("/api/v1/auth/user/login", { identifier: ADMIN, password: PASSWORD, isPlatformUser: true, staySignedIn: true });
if (login.status !== 200 || !login.body?.accessToken) {
  throw new Error(`Admin login failed HTTP ${login.status}: ${login.text.slice(0, 400)} (hint: server rejects IP host; default Host=localhost, override with --host)`);
}
const token = login.body.accessToken;
console.log(`Admin login OK (isSuperAdmin=${login.body.userProfile?.isSuperAdmin})\n`);

// --- Units: tree + list + lookup (merge by id) ---
console.log("Fetching units...");
const treeRes = await get(token, "/api/v1/units/tree");
if (treeRes.status !== 200) throw new Error(`GET /units/tree HTTP ${treeRes.status}`);
const treeRaw = treeRes.body;
let units = flattenTree(treeRaw);
const listRes = await get(token, "/api/v1/units?page=1&pageSize=100");
if (listRes.status !== 200) throw new Error(`GET /units HTTP ${listRes.status}`);
const lookupRes = await get(token, "/api/v1/units/lookup");
if (lookupRes.status !== 200) throw new Error(`GET /units/lookup HTTP ${lookupRes.status}`);

const byId = new Map(units.map((u) => [String(u.id), u]));
for (const u of [...itemsOf(listRes.body), ...itemsOf(lookupRes.body)]) {
  if (u.id && !byId.has(String(u.id))) {
    const flat = { ...u, parentId: u.parentId ?? u.parentUnitId ?? null, _depth: u.level ?? 0 };
    units.push(flat); byId.set(String(u.id), flat);
  }
}
units.sort((a, b) => (a._depth - b._depth) || String(a.code).localeCompare(String(b.code)));
console.log(`Units: ${units.length}\n`);

// Add hierarchy path to each unit
const unitById = new Map(units.map((u) => [String(u.id), u]));
for (const u of units) {
  const parts = []; let cur = u; const seen = new Set();
  while (cur && !seen.has(String(cur.id))) {
    seen.add(String(cur.id));
    parts.unshift(`${cur.code ?? "?"} (${cur.name ?? ""})`);
    cur = cur.parentId ? unitById.get(String(cur.parentId)) : null;
  }
  u.hierarchyPath = parts.join(" › ");
}

// --- Users: global (platform-scoped) + per unit ---
console.log("Fetching global users...");
const globalUsers = await fetchPaged(token, (p) => `/api/v1/users?page=${p}&pageSize=100`, "users");
const perUnit = new Map();
for (const u of units) {
  if (!u.id) continue;
  console.log(`Fetching users for ${u.code}...`);
  const list = await fetchPaged(token, (p) => `/api/v1/users/byUnitId/${encodeURIComponent(u.id)}?page=${p}&pageSize=100`, u.code);
  if (list.length) perUnit.set(String(u.id), list);
}

const seen = new Set(); const all = [];
for (const u of globalUsers) if (!seen.has(u.username)) { seen.add(u.username); all.push(u); }
for (const list of perUnit.values()) for (const u of list) if (!seen.has(u.username)) { seen.add(u.username); all.push(u); }
console.log(`\nDistinct users: ${all.length}\n`);

// --- Per-user detail + roles + optional login verification ---
const users = [];
for (const u of all) {
  let detail = null, roles = null;
  const d = await get(token, `/api/v1/users/${encodeURIComponent(u.id)}`);
  if (d.status === 200) detail = d.body;
  const r = await get(token, `/api/v1/users/${encodeURIComponent(u.id)}/roles`);
  if (r.status === 200) roles = r.body;

  let loginStatus = null, loginOk = null, loginError = null, workspaces = null;
  if (VERIFY) {
    const attempt = await post("/api/v1/auth/user/login", { identifier: u.username, password: PASSWORD, staySignedIn: true });
    loginStatus = attempt.status;
    loginOk = attempt.status === 200 && !!attempt.body?.accessToken;
    workspaces = attempt.body?.availableWorkspaces ?? null;
    if (!loginOk) loginError = attempt.body?.error ?? attempt.body?.message ?? attempt.text.slice(0, 300);
  }
  const rec = {
    username: u.username,
    password: PASSWORD,
    id: u.id,
    displayName: u.displayName ?? u.firstName ?? null,
    firstName: u.firstName ?? null,
    lastName: u.lastName ?? null,
    unitId: u.unitId ?? detail?.unitId ?? null,
    unitName: u.unitName ?? detail?.unitName ?? null,
    isActive: detail?.isActive ?? u.isActive,
    isSuperAdmin: detail?.isSuperAdmin ?? u.isSuperAdmin,
    level: detail?.level ?? u.level ?? null,
    externalUserId: detail?.externalUserId ?? u.externalUserId ?? null,
    externalSiteId: detail?.externalSiteId ?? u.externalSiteId ?? null,
    sourceState: detail?.sourceState ?? u.sourceState ?? null,
    phoneNumber: detail?.phoneNumber ?? u.phoneNumber ?? null,
    departmentName: u.departmentName ?? null,
    roles: detail?.roles ?? roles ?? [],
    roleNamesEn: (detail?.roles ?? roles ?? []).map((x) => x.roleNameEn).filter(Boolean),
    permissions: detail?.permissions ?? [],
    loginVerified: VERIFY ? loginOk : null,
    loginStatus,
    loginError,
    availableWorkspaces: workspaces,
    detail,
  };
  users.push(rec);
  console.log(`${u.username.padEnd(18)} ${VERIFY ? `login=${loginStatus} ok=${loginOk}` : "login=skipped"} unit=${rec.unitName || "Platform"} roles=${rec.roleNamesEn.join("|") || "-"}`);
}

// --- JSON output ---
const data = {
  generatedAt: new Date().toISOString(),
  backend: BASE,
  frontend: FRONT,
  password: PASSWORD,
  totals: {
    units: units.length,
    users: users.length,
    platformUsers: users.filter((u) => !u.unitId).length,
    unitUsers: users.filter((u) => u.unitId).length,
    loginVerifiedOk: VERIFY ? users.filter((u) => u.loginVerified).length : null,
    loginVerifiedFailed: VERIFY ? users.filter((u) => u.loginVerified === false).length : null,
  },
  hierarchy: treeRaw,
  units: units.map((u) => ({
    ...u,
    userCount: users.filter((x) => String(x.unitId) === String(u.id)).length,
    users: users.filter((x) => String(x.unitId) === String(u.id)).map((x) => x.username),
  })),
  users,
};
fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
fs.writeFileSync(OUT_JSON, JSON.stringify(data, null, 2) + "\n", "utf8");
console.log(`\nWrote ${OUT_JSON}`);

// --- Markdown output ---
const esc = (v) => (v === null || v === undefined || v === "" ? "—" : String(v));
const cell = (v) => esc(v).replace(/\|/g, "\\|").replace(/\n/g, " ");
function treeLines(nodes, prefix = "") {
  const lines = [];
  (nodes || []).forEach((n, i) => {
    const last = i === nodes.length - 1;
    lines.push(`${prefix}${last ? "└── " : "├── "}${n.code} — ${n.name} [level ${n.level}, profile: ${n.unitProfileName ?? "-"}, active: ${n.isActive}, externallyManaged: ${n.isExternallyManaged}]`);
    lines.push(...treeLines(n.children || [], prefix + (last ? "    " : "│   ")));
  });
  return lines;
}
const renderUser = (u) => {
  let s = `### \`${u.username}\` — ${esc(u.displayName)}\n\n`;
  s += `- **Username:** \`${u.username}\`\n- **Password:** \`${PASSWORD}\`\n`;
  s += `- **User ID (encrypted):** \`${esc(u.id)}\`\n- **Unit:** ${esc(u.unitName)} \`${esc(u.unitId)}\`\n`;
  s += `- **Login endpoint:** \`POST ${BASE}/api/v1/auth/user/login\` body \`{"identifier":"${u.username}","password":"${PASSWORD}"}\`\n`;
  s += VERIFY
    ? `- **Login verified:** ${u.loginVerified ? "✅ HTTP 200 — token issued" : "❌ HTTP " + u.loginStatus + " — " + esc(u.loginError)}\n`
    : `- **Login verified:** — skipped (--no-verify)\n`;
  s += `- **Active:** ${esc(u.isActive)} | **Super admin:** ${esc(u.isSuperAdmin)} | **Level:** ${esc(u.level)}\n`;
  s += `- **External user / site:** \`${esc(u.externalUserId)}\` / ${esc(u.externalSiteId)} | **Source state:** ${esc(u.sourceState)}\n`;
  if (u.roles?.length) s += `- **Roles:** ${u.roleNamesEn.join(", ")}\n`;
  if (u.roles?.length) {
    s += `\n| Role code | Role (EN) | Role (AR) | Role ID (encrypted) | Unit | Inherit to children |\n|---|---|---|---|---|---|\n`;
    for (const r of u.roles) s += `| \`${cell(r.roleCode)}\` | ${cell(r.roleNameEn)} | ${cell(r.roleNameAr)} | \`${cell(r.roleId)}\` | ${cell(r.unitName)} | ${cell(r.inheritToChildren)} |\n`;
  }
  if (u.permissions?.length) s += `\n- **Permissions (${u.permissions.length}):** \`${u.permissions.join("`, `")}\`\n`;
  return s + "\n";
};

let md = `# TMS Authentication Data — ${BASE.replace(/^https?:\/\//, "")}\n\n`;
md += `- **Generated:** ${data.generatedAt}\n- **Frontend:** ${FRONT} (login: ${FRONT}/login)\n- **Backend API:** ${BASE}/api/v1\n`;
md += `- **Password for all seeded users:** \`${PASSWORD}\`\n`;
md += `- **Totals:** ${data.totals.units} units, ${data.totals.users} users (${data.totals.platformUsers} platform + ${data.totals.unitUsers} unit users)` +
  (VERIFY ? `. Login verified: ${data.totals.loginVerifiedOk}/${data.totals.users} OK, ${data.totals.loginVerifiedFailed} failed.` : ". Login check skipped.") + `\n`;
md += `- **Regenerate:** \`node ${path.relative(scriptDir, path.join(scriptDir, "fetch-auth-data.mjs"))}\` (updates this file + \`passwd.json\`)\n\n`;
const failed = users.filter((u) => u.loginVerified === false);
if (failed.length) md += `> Login failures: ${failed.map((u) => `\`${u.username}\` (HTTP ${u.loginStatus}: ${u.loginError}). Password is still \`${PASSWORD}\` by seed.`).join(" ")}\n\n`;

md += `## Unit hierarchy\n\n\`\`\`text\n${treeLines(treeRaw).join("\n")}\n\`\`\`\n\n`;
md += `| # | Code | Name | Level | Profile | Unit ID (encrypted) | Parent ID | Hierarchy path | Active | Externally managed | Users |\n|---|---|---|---|---|---|---|---|---|---|---|\n`;
units.forEach((u, i) => {
  md += `| ${i + 1} | ${cell(u.code)} | ${cell(u.name)} | ${cell(u.level)} | ${cell(u.unitProfileName)} | \`${cell(u.id)}\` | ${u.parentId ? "`" + cell(u.parentId) + "`" : "— (root)"} | ${cell(u.hierarchyPath)} | ${cell(u.isActive)} | ${cell(u.isExternallyManaged)} | ${users.filter((x) => String(x.unitId) === String(u.id)).length} |\n`;
});
md += `\n## All users — summary\n\n| Username | Password | Unit | Roles (EN) | Login verified |\n|---|---|---|---|---|\n`;
for (const u of users) {
  md += `| \`${cell(u.username)}\` | \`${PASSWORD}\` | ${cell(u.unitName ?? "Platform (no unit)")} | ${cell(u.roleNamesEn.join(", "))} | ${VERIFY ? (u.loginVerified ? "✅ OK (200)" : `❌ FAILED (${u.loginStatus}): ${cell(u.loginError)}`) : "— skipped"} |\n`;
}
md += `\n## Users by unit\n\n`;
const platform = users.filter((u) => !u.unitId);
if (platform.length) { md += `### Platform (no unit)\n\n`; for (const u of platform) md += renderUser(u); }
for (const unit of units) {
  const list = users.filter((u) => String(u.unitId) === String(unit.id));
  md += `## ${unit.code} — ${unit.name} (${list.length} user${list.length === 1 ? "" : "s"})\n\n`;
  md += `- **Unit ID:** \`${unit.id}\`\n- **Parent:** ${unit.parentId ? "`" + unit.parentId + "`" : "— root"}\n- **Hierarchy path:** ${unit.hierarchyPath}\n\n`;
  for (const u of list) md += renderUser(u);
}
fs.writeFileSync(OUT_MD, md, "utf8");
console.log(`Wrote ${OUT_MD}`);
console.log(`Done: ${data.totals.units} units, ${data.totals.users} users.`);
