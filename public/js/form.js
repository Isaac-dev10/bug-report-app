// Bug form: photo preview, draft, create, edit and cancel.
import { $, esc } from './dom.js';
import { api } from './api.js';
import { state, directoryUser } from './store.js';
import { saveDraft, clearDraft } from './draft.js';
import { setTestedUsers, syncTested, pickedTestedUsernames } from './tested.js';

const MAX_PHOTOS = 5;
const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

function clearFormMessages() {
  $('formError').textContent = '';
  $('formOk').textContent = '';
}

function resetFormForNew() {
  const form = $('bugForm');
  state.editingId = null;
  form.reset();
  form.elements.status.value = 'Open';
  form.elements.priority.value = 'Medium';
  form.elements.severity.value = 'Major';
  $('preview').innerHTML = '';
  $('existingPhotos').hidden = true;
  $('existingList').innerHTML = '';
  $('formTitle').textContent = 'New bug report';
  $('submitBtn').textContent = 'Submit bug report';
  $('cancelEditBtn').hidden = true;
  setTestedUsers(state.currentUser && directoryUser(state.currentUser.username) ? [state.currentUser.username] : []);
}

export function startEdit(bug) {
  const form = $('bugForm');
  state.editingId = bug.bugId;
  clearFormMessages();

  const set = (name, value) => { if (form.elements[name]) form.elements[name].value = value || ''; };
  for (const name of ['title', 'module', 'type', 'priority', 'severity', 'status', 'description', 'preconditions', 'steps', 'expected', 'actual']) {
    set(name, bug[name]);
  }
  const testedNames = (bug.testedUsers && bug.testedUsers.length)
    ? bug.testedUsers.map((u) => u.username)
    : [bug.username || bug.createdByUsername || ''].filter(Boolean);
  setTestedUsers(testedNames);

  $('photoInput').value = '';
  $('preview').innerHTML = '';
  $('existingList').innerHTML = (bug.photos || []).map((p) => `
    <label class="flex flex-col gap-1 text-xs font-normal">
      <img src="${esc(p.url)}" alt="${esc(p.name)}" class="block w-24 h-16 object-cover rounded-box border border-base-300">
      <span class="flex items-center gap-1"><input type="checkbox" name="removeStoredName" value="${esc(p.storedName)}" class="checkbox checkbox-error checkbox-xs"> Remove this photo</span>
    </label>`).join('');
  $('existingPhotos').hidden = !(bug.photos && bug.photos.length);

  $('formTitle').textContent = 'Edit bug ' + bug.bugId;
  $('submitBtn').textContent = 'Save changes';
  $('cancelEditBtn').hidden = false;
  form.scrollIntoView({ behavior: 'smooth', block: 'start' });
  form.elements.title.focus();
}

function validatePhotos(files) {
  if (files.length > MAX_PHOTOS) return 'Max photos is ' + MAX_PHOTOS + '.';
  for (const file of files) {
    if (file.size > MAX_PHOTO_BYTES) return 'Photo "' + file.name + '" is too large. Max is 10 MB.';
  }
  return '';
}

export function wireForm({ onSaved }) {
  const form = $('bugForm');
  const photoInput = $('photoInput');
  const preview = $('preview');
  const formError = $('formError');
  const formOk = $('formOk');

  photoInput.addEventListener('change', () => {
    preview.innerHTML = '';
    for (const file of photoInput.files || []) {
      const img = document.createElement('img');
      img.alt = file.name;
      img.src = URL.createObjectURL(file);
      preview.appendChild(img);
    }
  });

  form.addEventListener('input', saveDraft);

  $('cancelEditBtn').addEventListener('click', () => { resetFormForNew(); clearFormMessages(); });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFormMessages();

    const files = photoInput.files || [];
    const photoProblem = validatePhotos(files);
    if (photoProblem) { formError.textContent = photoProblem; return; }

    syncTested();
    if (!pickedTestedUsernames().length) { formError.textContent = 'Pick at least one user you tested.'; return; }

    const body = new FormData(form);
    const removed = [...form.querySelectorAll('[name="removeStoredName"]:checked')].map((el) => el.value);
    body.delete('removeStoredName');
    if (removed.length) body.append('removePhotos', JSON.stringify(removed));

    const isEdit = !!state.editingId;
    const bugId = state.editingId;
    const button = $('submitBtn');
    button.disabled = true;
    button.textContent = 'Saving...';

    try {
      const bug = isEdit ? await api.updateBug(bugId, body) : await api.createBug(body);
      formOk.textContent = isEdit ? 'Saved changes to ' + bug.bugId + '.' : 'Saved as ' + bug.bugId + '. Thank you.';
      if (!isEdit) clearDraft();
      resetFormForNew();
      await onSaved(bug);
    } catch (err) {
      formError.textContent = err.message;
    } finally {
      button.disabled = false;
      button.textContent = state.editingId ? 'Save changes' : 'Submit bug report';
    }
  });
}
