// Bug detail page: shows one bug, its photos, status change, edit and delete.
import { $, esc, badgeClass, STATUSES } from './dom.js';
import { api, setUnauthorizedHandler } from './api.js';
import { state, bugUser, bugUnit, bugUnits, isMine } from './store.js';

const bugId = new URLSearchParams(location.search).get('id') || '';
let bug = null;

function showStatus(text) {
  $('status').textContent = text;
  $('status').hidden = !text;
  $('detail').hidden = !bug;
}

function renderBug() {
  if (!bug) return;
  const mine = isMine(bug);
  const user = bugUser(bug), unit = bugUnit(bug);

  $('bugTitle').innerHTML = esc(bug.bugId) + ' — ' + esc(bug.title) +
    (mine ? ' <span class="badge badge-secondary badge-sm">Mine</span>' : '');
  $('bugBadges').innerHTML =
    '<span class="' + badgeClass(bug.priority) + '">Priority: ' + esc(bug.priority) + '</span>' +
    '<span class="' + badgeClass(bug.severity) + '">Severity: ' + esc(bug.severity) + '</span>' +
    '<span class="badge badge-outline badge-sm">' + esc(bug.type) + '</span>' +
    '<span class="' + badgeClass(bug.status) + '">' + esc(bug.status) + '</span>' +
    '<span class="badge badge-ghost badge-sm">' + esc(bug.bugId) + '</span>';

  const rows = [
    ['Description', bug.description],
    ['Preconditions', bug.preconditions],
    ['Steps to reproduce', bug.steps],
    ['Expected results', bug.expected],
    ['Actual results', bug.actual],
    ['Module / Screen', bug.module],
    ['Users you tested', (bug.testedUsers && bug.testedUsers.length)
      ? bug.testedUsers.map((u) => u.name + ' (@' + u.username + ') — ' + u.unit).join('\n')
      : user],
    ['Unit', bugUnits(bug).join(', ') || unit],
    ['Type', bug.type],
  ];
  $('bugFields').innerHTML = rows.map(([label, value]) =>
    '<dt>' + esc(label) + '</dt><dd>' + esc(value) + '</dd>').join('');

  // Larger preview: click opens the full-size photo in a new tab.
  $('bugPhotos').innerHTML = (bug.photos && bug.photos.length)
    ? bug.photos.map((p) =>
        '<a href="' + esc(p.url) + '" target="_blank" rel="noopener" class="group block max-w-full">' +
        '<img src="' + esc(p.url) + '" alt="' + esc(p.name) + '" class="block w-full sm:w-96 max-h-72 object-contain rounded-box border border-base-300 bg-base-200 transition group-hover:border-primary">' +
        '<span class="mt-1 block text-xs text-base-content/60">' + esc(p.name) + ' — click to open full size</span></a>').join('')
    : '<span class="text-xs text-base-content/60">No photos on this bug.</span>';

  const statusSelect = $('statusSelect');
  statusSelect.innerHTML = STATUSES.map((s) =>
    '<option' + (s === bug.status ? ' selected' : '') + '>' + esc(s) + '</option>').join('');
  // Any logged-in user can change the status and edit. Only the owner can delete.
  statusSelect.disabled = false;

  $('editBtn').hidden = false;
  $('deleteBtn').hidden = !mine;
  $('detailError').textContent = '';
  showStatus('');
}

async function load() {
  if (!bugId) {
    $('bugMain').hidden = false;
    showStatus('No bug id in the link. Go back to the bug list.');
    return;
  }
  try {
    const me = await api.me();
    if (!me || !me.user) {
      $('bugMain').hidden = true;
      $('authScreen').hidden = false;
      return;
    }
    state.currentUser = me.user;
    $('bugMain').hidden = false;
    $('authScreen').hidden = true;
    $('userBadge').hidden = false;
    $('userBadge').textContent = 'Hello, ' + me.user.name;
    $('logoutBtn').hidden = false;
  } catch (_) {
    $('bugMain').hidden = true;
    $('authScreen').hidden = false;
    return;
  }

  bug = await api.getBug(bugId).catch(() => null);
  if (!bug) {
    bug = null;
    showStatus('Bug not found: ' + bugId);
    $('detail').hidden = true;
    return;
  }
  renderBug();
}

$('logoutBtn').addEventListener('click', async () => {
  try { await api.logout(); } catch (_) { /* no session is fine */ }
  location.href = '/';
});

$('statusSelect').addEventListener('change', async (e) => {
  if (!bug) return;
  $('detailError').textContent = '';
  try {
    bug = await api.setStatus(bug.bugId, e.target.value);
    renderBug();
  } catch (err) {
    $('detailError').textContent = err.message;
    e.target.value = bug.status;
  }
});

$('editBtn').addEventListener('click', () => {
  if (!bug) return;
  try { sessionStorage.setItem('tms_edit', bug.bugId); } catch (_) { /* session storage is optional */ }
  location.href = '/?edit=' + encodeURIComponent(bug.bugId);
});

$('deleteBtn').addEventListener('click', async () => {
  if (!bug) return;
  if (!confirm('Delete ' + bug.bugId + ' and its photos? This step cannot be undone.')) return;
  try {
    await api.deleteBug(bug.bugId);
    location.href = '/';
  } catch (err) {
    $('detailError').textContent = err.message;
  }
});

setUnauthorizedHandler(() => {
  $('bugMain').hidden = true;
  $('authScreen').hidden = false;
});

load().catch((err) => showStatus('Error: ' + err.message));
