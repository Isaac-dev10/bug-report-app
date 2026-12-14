// Users & Units page. Shows the fetched website users and a Refresh button.
import { $, esc } from './js/dom.js';
import { api, refreshDirectoryData } from './js/api.js';
import { PICK_KEY } from './js/store.js';

let directory = { users: [], units: [] };

function byUnit(users) {
  const groups = new Map();
  for (const user of users) {
    if (!groups.has(user.unit)) groups.set(user.unit, []);
    groups.get(user.unit).push(user);
  }
  return groups;
}

function unitCard(users) {
  return '<div class="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-2">' + users.map((u) =>
    '<div class="card bg-base-200"><div class="card-body p-2 gap-0.5"><b class="text-sm">' + esc(u.name) + '</b>' +
    '<span class="text-xs text-base-content/60">@' + esc(u.username) + '</span>' +
    '<span class="text-xs text-base-content/60">' + esc(u.unit) + '</span>' +
    '<div class="card-actions mt-1"><button type="button" class="btn btn-ghost btn-xs" data-pick-user="' + esc(u.username) + '">Use this user</button></div></div></div>'
  ).join('') + '</div>';
}

function render() {
  const query = $('search').value.trim().toLowerCase();
  const users = (directory.users || []).filter((u) =>
    !query || (u.username + ' ' + u.name + ' ' + u.unit).toLowerCase().includes(query));

  const groups = byUnit(users);
  // Website unit order first, then any unit that only appears on a user.
  const unitNames = (directory.units || []).map((u) => u.name).concat([...groups.keys()]);

  let html = '';
  for (const unitName of new Set(unitNames)) {
    const members = groups.get(unitName);
    if (!members) continue;
    html += '<div class="mt-2.5"><h3 class="text-sm font-bold text-primary mb-1.5">' + esc(unitName) + ' (' + members.length + ')</h3>' + unitCard(members) + '</div>';
  }

  $('list').innerHTML = html || '<p class="text-xs text-base-content/60">No users found. Click Refresh.</p>';
  $('status').textContent = users.length + ' user(s) shown. Unit data comes from the website list (no passwords shown here).';
}

async function load() {
  $('status').textContent = 'Loading users...';
  const me = await api.me();
  if (!me || !me.user) { location.href = '/'; return; }
  directory = await api.directory();
  render();
}

async function refresh() {
  $('status').textContent = 'Refreshing users and units...';
  $('refreshBtn').disabled = true;
  try {
    const { directory: fresh, ok, error } = await refreshDirectoryData();
    directory = fresh;
    render();
    $('status').textContent = ok
      ? 'List refreshed: ' + (directory.users || []).length + ' users, ' + (directory.units || []).length + ' units.'
      : 'Refresh kept the saved list. ' + error;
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
  try { localStorage.setItem(PICK_KEY, username); } catch (_) { /* storage is optional */ }
  location.href = '/';
});

load().catch((err) => { $('status').textContent = 'Error: ' + err.message; });
