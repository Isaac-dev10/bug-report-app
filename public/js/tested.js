// "Users you tested" picker. You can pick more than one user.
// Each user has a unit in the website list. You cannot edit the unit.
// The server reads each user and its unit from the website list and writes them to the data file.
import { $, esc } from './dom.js';
import { refreshDirectoryData } from './api.js';
import { state, directoryUser, PICK_KEY } from './store.js';
import { saveDraft } from './draft.js';

let searchText = '';

function listEl() { return $('testedUserList'); }

export function pickedTestedUsernames() {
  const el = listEl();
  if (!el) return [];
  return [...el.querySelectorAll('input[type="checkbox"]:checked')].map((input) => input.value);
}

export function setTestedUsers(usernames) {
  const el = listEl();
  if (!el) return;
  const wanted = new Set((usernames || []).map((v) => String(v).trim().toLowerCase()).filter(Boolean));
  el.querySelectorAll('input[type="checkbox"]').forEach((input) => {
    input.checked = wanted.has(String(input.value).toLowerCase());
  });
  syncTested();
}

// The unit text comes only from the picked users. The tester cannot edit it.
export function syncTested() {
  const picked = pickedTestedUsernames().map(directoryUser).filter(Boolean);
  const hidden = $('testedUsernames');
  if (hidden) hidden.value = picked.map((u) => u.username).join(',');
  const unitsEl = $('testedUnits');
  if (unitsEl) {
    const units = [...new Set(picked.map((u) => u.unit).filter(Boolean))];
    unitsEl.textContent = picked.length
      ? 'Unit (from the website list, not editable): ' + units.join(', ')
      : 'Pick at least one user. The unit comes from the website list.';
  }
}

function renderList(keepChecked) {
  const el = listEl();
  if (!el) return;
  const q = searchText.trim().toLowerCase();
  const users = (state.directory.users || []).filter((u) =>
    !q || (u.username + ' ' + u.name + ' ' + u.unit).toLowerCase().includes(q));
  el.innerHTML = users.length ? users.map((u) =>
    '<label class="tested-user">' +
      '<input type="checkbox" name="testedUsers" class="checkbox checkbox-primary checkbox-xs" value="' + esc(u.username) + '">' +
      '<span class="min-w-0">' +
        '<span class="block text-xs font-semibold truncate">' + esc(u.name) + ' <span class="font-normal opacity-60">@' + esc(u.username) + '</span></span>' +
        '<span class="block text-xs opacity-60 truncate">' + esc(u.unit) + '</span>' +
      '</span>' +
    '</label>').join('')
    : '<p class="text-xs opacity-60 p-1.5">No user matches. Click Refresh users.</p>';
  setTestedUsers(keepChecked);
}

export function fillTestedSelectors() {
  if (!listEl()) return;
  let checked = pickedTestedUsernames();
  if (!checked.length && !state.editingId && state.currentUser && directoryUser(state.currentUser.username)) {
    checked = [state.currentUser.username];
  }
  renderList(checked);
  applyPickedTester();
}

// The Users & Units page sends one user back. This picker adds it to the selection.
function applyPickedTester() {
  const picked = localStorage.getItem(PICK_KEY);
  if (!picked) return;
  localStorage.removeItem(PICK_KEY);
  if (!directoryUser(picked)) return;
  const checked = pickedTestedUsernames();
  if (!checked.includes(picked)) checked.push(picked);
  setTestedUsers(checked);
  saveDraft();
}

export async function refreshTestedUsers(showError) {
  const btn = $('refreshUsersBtn');
  if (btn) btn.disabled = true;
  try {
    const { directory, ok, error } = await refreshDirectoryData();
    state.directory = directory;
    fillTestedSelectors();
    if (!ok && showError) alert('Refresh failed: ' + (error || 'website not reached'));
  } catch (err) {
    if (showError) alert('Refresh failed: ' + err.message);
  } finally {
    if (btn) btn.disabled = false;
  }
}

export function wireTested() {
  const el = listEl();
  if (el) el.addEventListener('change', () => { syncTested(); saveDraft(); });

  const search = $('testedUserSearch');
  if (search) search.addEventListener('input', () => {
    searchText = search.value;
    renderList(pickedTestedUsernames());
  });

  const refreshBtn = $('refreshUsersBtn');
  if (refreshBtn) refreshBtn.addEventListener('click', (e) => { e.preventDefault(); refreshTestedUsers(true); });
}
