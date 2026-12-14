// Bootstrap for the bug report page. This file wires the modules together.
import { $ } from './dom.js';
import { api, setUnauthorizedHandler } from './api.js';
import { state, saveExpanded } from './store.js';
import { wireAuth, showAuth, showApp, restoreSession } from './auth.js';
import { wireForm, startEdit } from './form.js';
import { wireList, render } from './list.js';
import { wireTested, syncTested } from './tested.js';
import { restoreDraft } from './draft.js';
import { loadDirectory } from './directory-data.js';

async function reload() {
  try {
    state.bugs = await api.listBugs();
  } catch (err) {
    if (err.status !== 401) $('empty').textContent = 'Error: ' + err.message;
    return;
  }
  await loadDirectory();
  render();
}

function enterApp(user) {
  state.currentUser = user;
  showApp(user);
  // Restore the draft after the user list loads, so the saved user and unit can be picked.
  // If the bug detail page sent an edit request, open that bug in the form.
  reload().then(() => {
    const editId = new URLSearchParams(location.search).get('edit') || '';
    if (editId) {
      const bug = state.bugs.find((b) => b.bugId === editId);
      if (bug) {
        startEdit(bug);
        history.replaceState({}, '', '/');
        return;
      }
    }
    restoreDraft();
    syncTested();
  });
}

function leaveApp() {
  state.currentUser = null;
  state.bugs = [];
  state.editingId = null;
  $('list').innerHTML = '';
  showAuth();
}

setUnauthorizedHandler(leaveApp);

wireAuth({ onLogin: enterApp, onLogout: leaveApp });
wireTested();
wireForm({
  onSaved: async (bug) => {
    await reload();
    state.expanded.add(bug.bugId);
    saveExpanded();
    render();
    const card = $('bug-' + CSS.escape(bug.bugId));
    if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  },
});
wireList({ onEdit: startEdit, reload });
$('refreshBtn').addEventListener('click', reload);

showAuth();

restoreSession().then((user) => {
  if (user) enterApp(user);
});
