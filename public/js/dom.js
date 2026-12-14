// Small DOM helpers. No state here.
export const $ = (id) => document.getElementById(id);

export function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

// Fill a select from a list of { value, label }. A missing current value clears the select.
export function fillSelect(el, items, placeholder, current) {
  if (!el) return;
  el.innerHTML = '<option value="">' + placeholder + '</option>' + items.map((item) =>
    '<option value="' + esc(item.value) + '">' + esc(item.label) + '</option>'
  ).join('');
  el.value = current || '';
}

// daisyUI badge colour for priority, severity and status values.
export function badgeClass(value) {
  if (['Critical', 'Blocker'].includes(value)) return 'badge badge-error badge-sm';
  if (value === 'Open') return 'badge badge-error badge-outline badge-sm';
  if (['High', 'Major'].includes(value)) return 'badge badge-warning badge-sm';
  if (['Closed', 'Fixed'].includes(value)) return 'badge badge-success badge-sm';
  return 'badge badge-sm';
}

export const SEVERITY_RANK = { Blocker: 0, Major: 1, Minor: 2 };
export const PRIORITY_RANK = { Critical: 0, High: 1, Medium: 2, Low: 3 };
export const STATUSES = ['Open', 'In Progress', 'Fixed', 'Closed', 'Reopened'];
