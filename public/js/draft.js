// Draft auto-save for the bug form. A draft is never saved while an edit is open.
import { $ } from './dom.js';
import { state } from './store.js';

const DRAFT_KEY = 'tms_draft';

export function saveDraft() {
  if (state.editingId) return;
  const form = $('bugForm');
  if (!form) return;
  const data = {};
  for (const el of form.elements) {
    if (!el.name || el.type === 'file') continue;
    if (el.type === 'checkbox') {
      if (!Array.isArray(data[el.name])) data[el.name] = [];
      if (el.checked) data[el.name].push(el.value);
    } else {
      data[el.name] = el.value;
    }
  }
  localStorage.setItem(DRAFT_KEY, JSON.stringify(data));
}

export function restoreDraft() {
  const form = $('bugForm');
  if (!form) return;
  let data = {};
  try { data = JSON.parse(localStorage.getItem(DRAFT_KEY) || '{}'); } catch (_) { data = {}; }
  for (const [name, value] of Object.entries(data)) {
    const els = [...form.querySelectorAll('[name="' + CSS.escape(name) + '"]')].filter((el) => el.type !== 'file');
    if (!els.length) continue;
    if (Array.isArray(value)) {
      const wanted = new Set(value);
      els.forEach((el) => { el.checked = wanted.has(el.value); });
    } else if (els[0].type !== 'checkbox') {
      els[0].value = value;
    }
  }
}

export function clearDraft() {
  localStorage.removeItem(DRAFT_KEY);
}
