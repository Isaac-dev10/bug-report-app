#!/usr/bin/env node
/**
 * Fetch fresh data, then render passwd.json into passwd.html.
 * The HTML contains ready-made cards. A browser does not need JavaScript
 * to show the cards. JavaScript only adds search and expand/collapse.
 *
 * Usage:
 *   node render-html.mjs              fetch fresh, then render
 *   node render-html.mjs --no-fetch   render existing passwd.json only
 *   node render-html.mjs --fetch-only fetch only (no HTML)
 * Extra flags pass through to fetch-auth-data.mjs (--base, --password, --no-verify, ...)
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const fetchScript = path.join(scriptDir, "fetch-auth-data.mjs");
const input = path.join(scriptDir, "passwd.json");
const output = path.join(scriptDir, "passwd.html");
const wantFetchOnly = process.argv.includes("--fetch-only");
const wantNoFetch = process.argv.includes("--no-fetch");

if (!wantNoFetch) {
  console.log("Refreshing: fetching all units and users...");
  const passthrough = process.argv.slice(2).filter((a) => a !== "--fetch-only" && a !== "--no-fetch");
  const res = spawnSync(process.execPath, [fetchScript, ...passthrough], { stdio: "inherit", cwd: scriptDir });
  if (res.status !== 0) { console.error("Fetch failed. Run: node fetch-auth-data.mjs"); process.exit(res.status || 1); }
}
if (wantFetchOnly) { console.log("Fetch only done: " + input); process.exit(0); }
if (!fs.existsSync(input)) { console.error("Missing " + input + ". Run: node fetch-auth-data.mjs"); process.exit(1); }

const data = JSON.parse(fs.readFileSync(input, "utf8"));
const totals = data.totals || {};
const frontend = String(data.frontend || "").replace(/\/$/, "");
const backend = String(data.backend || "").replace(/\/$/, "");
const loginUrl = frontend ? frontend + "/login" : "#";

function esc(v) {
  return String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function userCard(u) {
  const ok = u.loginVerified === true;
  const skipped = u.loginVerified == null;
  const statusClass = skipped ? "" : ok ? " ok" : " fail";
  const statusText = skipped ? "not checked" : ok ? "Login OK" : "Login failed";
  const roles = (u.roleNamesEn || []).map((r) => '<span class="role">' + esc(r) + "</span>").join("");
  const perms = (u.permissions || []).map((p) => "<span>" + esc(p) + "</span>").join("");
  const unitAttr = esc(u.unitId || "");
  const statusAttr = ok ? "ok" : u.loginVerified === false ? "fail" : "";
  let h = "";
  h += '<article class="user-card" data-username="' + esc(String(u.username || "").toLowerCase()) + '" data-unit="' + unitAttr + '" data-status="' + statusAttr + '">';
  h += '<div class="card-top"><span class="uname">' + esc(u.username) + '</span><span class="badge' + statusClass + '">' + statusText + "</span></div>";
  h += '<div class="display">' + esc(u.displayName || u.username) + "</div>";
  h += '<div class="row"><span>Unit</span><b>' + esc(u.unitName || "Platform (no unit)") + "</b></div>";
  h += '<div class="row"><span>Password</span><b class="mono">' + esc(data.password || "") + "</b></div>";
  h += '<div class="row"><span>Active / Super admin / Level</span><b>' + esc(u.isActive) + " / " + esc(u.isSuperAdmin) + " / " + esc(u.level) + "</b></div>";
  if (u.loginVerified === false) h += '<div class="row error"><span>Login error</span><b>' + esc(u.loginStatus) + " " + esc(u.loginError) + "</b></div>";
  if (roles) h += '<div class="roles">' + roles + "</div>";
  if (perms) h += '<details><summary>Permissions (' + (u.permissions || []).length + ")</summary><div class=\"perm-list\">" + perms + "</div></details>";
  h += '<div class="actions"><a class="login-btn" href="' + esc(loginUrl) + '" target="_blank" rel="noopener">Open login page</a>';
  h += '<button type="button" class="copy-btn" data-copy="' + esc(u.username) + "\n" + esc(data.password || "") + '">Copy username and password</button></div>';
  h += "</article>";
  return h;
}
function unitSection(node, depth) {
  const unit = (data.units || []).find((u) => String(u.id) === String(node.id)) || {};
  const users = (data.users || []).filter((u) => String(u.unitId) === String(node.id));
  const cards = users.length ? '<div class="users">' + users.map(userCard).join("") + "</div>" : '<p class="muted">No users in this unit.</p>';
  const children = (node.children || []).map((c) => unitSection(c, depth + 1)).join("");
  let h = '<section class="unit' + (depth === 0 ? " root" : "") + '" data-unitid="' + esc(node.id) + '">';
  h += '<div class="unit-head" role="button" tabindex="0" title="Click to expand or collapse">';
  h += '<span class="collapse" aria-hidden="true">&#9660;</span>';
  h += '<span class="code">' + esc(node.code) + "</span>";
  h += '<span class="name">' + esc(node.name) + "</span>";
  h += '<span class="badge">level ' + esc(node.level) + "</span>";
  if (node.unitProfileName) h += '<span class="badge">' + esc(node.unitProfileName) + "</span>";
  h += '<span class="badge">' + users.length + " user" + (users.length === 1 ? "" : "s") + "</span>";
  h += '<span class="badge ' + (node.isActive ? "ok" : "fail") + '">' + (node.isActive ? "active" : "inactive") + "</span>";
  h += "</div>";
  h += '<div class="path">' + esc(unit.hierarchyPath || node.code) + "</div>";
  h += '<div class="children">' + cards + children + "</div>";
  h += "</section>";
  return h;
}

const platformUsers = (data.users || []).filter((u) => !u.unitId);
let platformHtml = "";
if (platformUsers.length) {
  platformHtml = '<section class="unit root"><div class="unit-head"><span class="collapse">&#9660;</span><span class="code">PLATFORM</span><span class="name">Platform (no unit)</span><span class="badge">' + platformUsers.length + " users</span></div>" +
    '<div class="children"><div class="users">' + platformUsers.map(userCard).join("") + "</div></div></section>";
}
const treeHtml = (data.hierarchy || []).map((n) => unitSection(n, 0)).join("");
const unitOptions = (data.units || []).map((u) => '<option value="' + esc(u.id) + '">' + esc(u.code) + " &mdash; " + esc(u.name) + "</option>").join("");
const stat = (n, l) => '<div class="stat"><div class="n">' + esc(n == null ? "-" : n) + '</div><div class="l">' + esc(l) + "</div></div>";

const html = `<!DOCTYPE html>
<html lang="en" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>TMS Auth Data &mdash; Hierarchy</title>
<style>
:root{--bg:#0f172a;--panel:#1e293b;--card:#273449;--border:#334155;--text:#e2e8f0;--muted:#94a3b8;--accent:#38bdf8;--ok:#22c55e;--fail:#ef4444;--warn:#f59e0b}
*{box-sizing:border-box}
body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:var(--bg);color:var(--text);line-height:1.5}
header{padding:18px 24px;border-bottom:1px solid var(--border);background:linear-gradient(180deg,#1e293b,#0f172a);position:sticky;top:0;z-index:5}
header h1{margin:0;font-size:20px}header .meta{color:var(--muted);font-size:12px;margin-top:4px}
.datalinks{margin-top:8px;font-size:13px;display:flex;gap:14px;flex-wrap:wrap;align-items:center}
.datalinks .label{color:var(--muted);font-size:11px;text-transform:uppercase;letter-spacing:.05em}
.datalinks a{color:var(--accent);text-decoration:none;font-weight:600}
.datalinks a:hover{text-decoration:underline}
.datalinks a.btn{background:var(--accent);color:#0f172a;padding:4px 10px;border-radius:6px}
.toolbar{display:flex;gap:10px;flex-wrap:wrap;margin-top:10px}
.toolbar input,.toolbar select{background:var(--card);border:1px solid var(--border);color:var(--text);padding:6px 10px;border-radius:6px;font-size:13px}
.toolbar button{background:var(--accent);border:none;color:#0f172a;padding:6px 12px;border-radius:6px;font-weight:600;cursor:pointer;font-size:13px}
main{padding:20px 24px;max-width:1400px;margin:0 auto}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-bottom:20px}
.stat{background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:14px}
.stat .n{font-size:26px;font-weight:700;color:var(--accent)}.stat .l{font-size:12px;color:var(--muted)}
.tree{background:var(--panel);border:1px solid var(--border);border-radius:12px;padding:16px}
.unit{margin:10px 0;border-left:3px solid var(--accent);padding-left:14px}
.unit.root{border-left-color:var(--warn)}
.unit-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap;cursor:pointer;user-select:none;padding:4px 0}
.unit-head .code{font-weight:700;color:var(--accent)}
.unit-head .name{font-weight:600}
.unit.collapsed>.children{display:none}
.unit.collapsed .collapse{transform:rotate(-90deg);display:inline-block}
.collapse{color:var(--muted);font-size:12px;display:inline-block;transition:transform .15s}
.badge{font-size:11px;padding:2px 8px;border-radius:999px;background:var(--card);border:1px solid var(--border);color:var(--muted)}
.badge.ok{color:var(--ok);border-color:var(--ok)}
.badge.fail{color:var(--fail);border-color:var(--fail)}
.path{color:var(--muted);font-size:11px;margin-top:2px}
.children{margin-left:8px;margin-top:6px}
.users{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px;margin:10px 0}
.user-card{background:var(--card);border:1px solid var(--border);border-radius:10px;padding:14px;font-size:13px}
.user-card:hover{border-color:var(--accent)}
.card-top{display:flex;justify-content:space-between;align-items:flex-start;gap:8px}
.uname{font-weight:700;color:var(--accent);font-family:ui-monospace,monospace;font-size:15px;word-break:break-all}
.display{font-weight:600;margin:2px 0 8px}
.user-card .row{display:flex;justify-content:space-between;gap:8px;margin:3px 0}
.user-card .row span{color:var(--muted);font-size:11px;text-transform:uppercase}
.user-card .row b{font-weight:500;text-align:right;word-break:break-all}
.user-card .row.error b{color:var(--fail)}
.mono{font-family:ui-monospace,monospace}
.roles{margin-top:8px;display:flex;flex-wrap:wrap;gap:4px}
.role{background:#0f172a;border:1px solid var(--border);padding:2px 6px;border-radius:4px;font-size:11px}
.user-card details{margin-top:8px}
.user-card summary{cursor:pointer;color:var(--accent);font-size:12px}
.perm-list{margin-top:6px;max-height:120px;overflow:auto}
.perm-list span{display:inline-block;margin:1px 2px;padding:1px 5px;background:#0f172a;border-radius:3px;font-size:10px}
.actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
.login-btn{background:var(--accent);color:#0f172a;text-decoration:none;font-weight:600;font-size:12px;padding:6px 10px;border-radius:6px}
.copy-btn{background:transparent;border:1px solid var(--border);color:var(--text);font-size:12px;padding:6px 10px;border-radius:6px;cursor:pointer}
.copy-btn:hover{border-color:var(--accent);color:var(--accent)}
.muted{color:var(--muted);font-size:12px}
.hidden{display:none!important}
footer{padding:16px 24px;border-top:1px solid var(--border);color:var(--muted);font-size:12px}
footer a{color:var(--accent)}
</style>
</head>
<body>
<header>
  <h1>TMS Authentication Data &mdash; Unit Hierarchy</h1>
  <div class="meta">Generated: ${esc(data.generatedAt)} | Backend: ${esc(backend)} | Frontend: ${esc(frontend)} | Password (all seeded): ${esc(data.password || "")}</div>
  <nav class="datalinks" aria-label="Data links">
    <span class="label">Data:</span>
    <a href="passwd.json">passwd.json (JSON data)</a>
    <a href="passwd.md">passwd.md (Markdown data)</a>
    <a href="passwd.html">passwd.html (this page)</a>
    <a href="${esc(loginUrl)}" target="_blank" rel="noopener">Frontend login: ${esc(loginUrl)}</a>
    <a href="${esc(backend)}" target="_blank" rel="noopener">Backend API: ${esc(backend)}</a>
    <a class="btn" href="passwd.json" download>Download JSON data</a>
  </nav>
  <div class="toolbar">
    <input id="search" placeholder="Search username / role / unit..." style="flex:1;min-width:200px">
    <select id="unitFilter"><option value="">All units</option>${unitOptions}</select>
    <select id="statusFilter"><option value="">All login statuses</option><option value="ok">Login OK</option><option value="fail">Login failed</option></select>
    <button id="expandAll" type="button">Expand all</button>
    <button id="collapseAll" type="button">Collapse all</button>
  </div>
</header>
<main>
  <div class="stats">
    ${stat(totals.units, "Units")}
    ${stat(totals.users, "Users")}
    ${stat(totals.platformUsers, "Platform users")}
    ${stat(totals.unitUsers, "Unit users")}
    ${stat(totals.loginVerifiedOk, "Login OK")}
    ${stat(totals.loginVerifiedFailed, "Login failed")}
  </div>
  <div class="tree">
    ${treeHtml}
    ${platformHtml}
  </div>
</main>
<footer>
  Data files in this folder:
  <a href="passwd.json">passwd.json</a> |
  <a href="passwd.md">passwd.md</a> |
  <a href="passwd.html">passwd.html</a>
  &mdash; Refresh with <code>node render-html.mjs</code> in this folder.
</footer>
<script>
(function () {
  function applyFilters() {
    var q = document.getElementById("search").value.toLowerCase().trim();
    var uf = document.getElementById("unitFilter").value;
    var sf = document.getElementById("statusFilter").value;
    var cards = document.querySelectorAll(".user-card");
    for (var i = 0; i < cards.length; i++) {
      var el = cards[i];
      var show = true;
      if (q && el.textContent.toLowerCase().indexOf(q) === -1 && el.dataset.username.indexOf(q) === -1) show = false;
      if (uf && el.dataset.unit !== uf) show = false;
      if (sf && el.dataset.status !== sf) show = false;
      el.classList.toggle("hidden", !show);
    }
  }
  document.getElementById("search").addEventListener("input", applyFilters);
  document.getElementById("unitFilter").addEventListener("change", applyFilters);
  document.getElementById("statusFilter").addEventListener("change", applyFilters);
  document.getElementById("expandAll").addEventListener("click", function () {
    var units = document.querySelectorAll(".unit");
    for (var i = 0; i < units.length; i++) units[i].classList.remove("collapsed");
  });
  document.getElementById("collapseAll").addEventListener("click", function () {
    var units = document.querySelectorAll(".unit");
    for (var i = 0; i < units.length; i++) units[i].classList.add("collapsed");
  });
  document.querySelector(".tree").addEventListener("click", function (event) {
    if (event.target.closest(".user-card") || event.target.closest("a") || event.target.closest("button")) return;
    var head = event.target.closest(".unit-head");
    if (head) head.parentElement.classList.toggle("collapsed");
  });
  document.querySelector(".tree").addEventListener("click", function (event) {
    var btn = event.target.closest(".copy-btn");
    if (!btn) return;
    var text = btn.dataset.copy;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        var old = btn.textContent;
        btn.textContent = "Copied";
        setTimeout(function () { btn.textContent = old; }, 1200);
      });
    }
  });
})();
</script>
</body>
</html>`;

fs.writeFileSync(output, html, "utf8");
console.log("Wrote " + output);
console.log("Cards: " + (data.users || []).length + " users in " + (data.units || []).length + " units (static HTML, no JSON dump).");
