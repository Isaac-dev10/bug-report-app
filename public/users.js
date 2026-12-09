'use strict';
const $ = (id) => document.getElementById(id);
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
let directory = { users: [], units: [] };

function render() {
  const q = $('search').value.trim().toLowerCase();
  const users = (directory.users || []).filter((u) => !q || (u.username + ' ' + u.name + ' ' + u.unit).toLowerCase().includes(q));
  const byUnit = new Map();
  for (const u of users) { if (!byUnit.has(u.unit)) byUnit.set(u.unit, []); byUnit.get(u.unit).push(u); }
  const order = (directory.units || []).map((u) => u.name).concat([...byUnit.keys()].filter((n) => !(directory.units || []).some((u) => u.name === n)));
  let html = '';
  for (const unitName of [...new Set(order)]) {
    const members = byUnit.get(unitName) || [];
    if (!members.length) continue;
    html += '<div class="dir-unit"><h3>' + esc(unitName) + ' (' + members.length + ')</h3><div class="dir-users">' +
      members.map((u) => '<div class="dir-card"><b>' + esc(u.name) + '</b><span class="hint">@' + esc(u.username) + '</span><br><span class="hint">' + esc(u.unit) + '</span>' +
        '<br><button type="button" class="button secondary small" data-pick-user="' + esc(u.username) + '">Use this user</button></div>').join('') + '</div></div>';
  }
  $('list').innerHTML = html || '<p class="hint">No users found. Click Refresh.</p>';
  $('count').textContent = users.length + ' shown';
  $('status').textContent = users.length + ' user(s) shown. Unit data comes from the website list (no passwords shown here).';
}

async function load() {
  $('status').textContent = 'Loading users...';
  const me = await fetch('/api/auth/me');
  if (!me.ok) { location.href = '/'; return; }
  const res = await fetch('/api/directory');
  if (!res.ok) { $('status').textContent = 'Please log in first.'; return; }
  directory = await res.json();
  render();
}

async function refresh() {
  $('status').textContent = 'Refreshing users and units...';
  $('refreshBtn').disabled = true;
  try {
    const res = await fetch('/api/directory/refresh', { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (data.directory) directory = data.directory;
    else if (res.ok) { const r2 = await fetch('/api/directory'); if (r2.ok) directory = await r2.json(); }
    render();
    $('status').textContent = res.ok
      ? 'List refreshed: ' + (directory.users || []).length + ' users, ' + (directory.units || []).length + ' units.'
      : 'Refresh kept the saved list. ' + (data.error || '');
  } catch (err) {
    $('status').textContent = 'Refresh failed: ' + err.message;
  } finally {
    $('refreshBtn').disabled = false;
  }
}

$('refreshBtn').addEventListener('click', refresh);
$('search').addEventListener('input', render);
$('list').addEventListener('click', (e) => {
  const username = e.target.getAttribute('data-pick-user');
  if (!username) return;
  try { localStorage.setItem('tms_picked_tester', username); } catch (_) {}
  location.href = '/';
});

load().catch((err) => { $('status').textContent = 'Error: ' + err.message; });
