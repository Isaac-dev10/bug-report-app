// Bug list: filters, sort, expand/shrink, daisyUI cards and join pagination.
import { $, esc, badgeClass, SEVERITY_RANK, PRIORITY_RANK, STATUSES } from './dom.js';
import { api } from './api.js';
import { state, bugUser, bugUnit, bugUserNames, bugUnits, isMine, saveFilters, saveExpanded, resetFilters } from './store.js';

export function applyFilters() {
  let shown = state.bugs.slice();
  const f = state.filters;
  const q = f.q.trim().toLowerCase();

  if (q) {
    shown = shown.filter((b) => [b.bugId, b.title, b.description, b.module, b.type, ...bugUserNames(b), ...bugUnits(b)]
      .join(' ').toLowerCase().includes(q));
  }
  if (f.severity) shown = shown.filter((b) => b.severity === f.severity);
  if (f.priority) shown = shown.filter((b) => b.priority === f.priority);
  if (f.type) shown = shown.filter((b) => b.type === f.type);
  if (f.status) shown = shown.filter((b) => b.status === f.status);
  if (f.user) shown = shown.filter((b) => bugUserNames(b).includes(f.user));
  if (f.unit) shown = shown.filter((b) => bugUnits(b).includes(f.unit));
  if (f.mineOnly) shown = shown.filter(isMine);

  // There is no Created At field. Oldest first means the saved list order.
  const order = (a, b) => state.bugs.indexOf(a) - state.bugs.indexOf(b);
  if (f.sort === 'oldest') shown.sort(order);
  else if (f.sort === 'newest') shown.sort((a, b) => order(b, a));
  else if (f.sort === 'severity') shown.sort((a, b) => (SEVERITY_RANK[a.severity] ?? 9) - (SEVERITY_RANK[b.severity] ?? 9) || order(b, a));
  else if (f.sort === 'priority') shown.sort((a, b) => (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9) || order(b, a));
  else if (f.sort === 'title') shown.sort((a, b) => String(a.title).localeCompare(String(b.title)));

  return shown;
}

function bugCard(bug) {
  const open = state.expanded.has(bug.bugId);
  const mine = isMine(bug);
  const user = bugUser(bug), unit = bugUnit(bug);
  const firstPhoto = bug.photos && bug.photos[0];

  return `
    <article class="bug-card card card-sm bg-base-100 shadow-sm self-start" id="bug-${esc(bug.bugId)}">
      ${firstPhoto ? `<figure class="bug-card-figure"><img src="${esc(firstPhoto.url)}" alt="${esc(firstPhoto.name)}" class="w-full h-full object-cover"></figure>` : ''}
      <div class="card-body p-3 gap-1.5">
        <h3 class="card-title text-sm leading-snug">
          <a class="link link-hover" href="/bug.html?id=${encodeURIComponent(bug.bugId)}">${esc(bug.bugId)} — ${esc(bug.title)}</a>
          <span class="${badgeClass(bug.priority)}">Priority: ${esc(bug.priority)}</span>
        </h3>
        <p class="text-xs text-base-content/70 line-clamp-2">${esc(bug.description)}</p>
        <div class="flex gap-1 flex-wrap">
          <span class="${badgeClass(bug.severity)}">Severity: ${esc(bug.severity)}</span>
          <span class="badge badge-sm badge-outline">${esc(bug.type)}</span>
          <span class="${badgeClass(bug.status)}">${esc(bug.status)}</span>
          ${mine ? '<span class="badge badge-sm badge-secondary">Mine</span>' : ''}
          ${(bug.photos && bug.photos.length) ? `<span class="badge badge-sm badge-ghost">${bug.photos.length} photo(s)</span>` : ''}
        </div>
        <p class="text-xs text-base-content/60">${esc(user)}${unit ? ' · ' + esc(unit) : ''}${bug.module ? ' · ' + esc(bug.module) : ''}</p>
        ${open ? `<dl class="bug-fields">
          <dt>Preconditions</dt><dd>${esc(bug.preconditions)}</dd>
          <dt>Steps</dt><dd>${esc(bug.steps)}</dd>
          <dt>Expected</dt><dd>${esc(bug.expected)}</dd>
          <dt>Actual</dt><dd>${esc(bug.actual)}</dd>
        </dl>
        ${(bug.photos && bug.photos.length) ? '<div class="flex gap-1.5 flex-wrap mt-1">' + bug.photos.map((p) =>
          `<a href="${esc(p.url)}" target="_blank" rel="noopener"><img src="${esc(p.url)}" alt="${esc(p.name)}" class="w-24 h-16 object-cover rounded-box border border-base-300"></a>`).join('') + '</div>' : ''}` : ''}
        <div class="card-actions bug-card-actions justify-end items-center">
          <a class="btn btn-primary btn-xs" href="/bug.html?id=${encodeURIComponent(bug.bugId)}">View bug</a>
          <button type="button" class="btn btn-ghost btn-xs" data-toggle="${esc(bug.bugId)}">${open ? 'Shrink' : 'Expand'}</button>
          ${open ? `<button type="button" class="btn btn-ghost btn-xs" data-edit="${esc(bug.bugId)}">Edit</button>
          ${mine ? `<button type="button" class="btn btn-ghost btn-xs text-error" data-delete="${esc(bug.bugId)}">Delete</button>` : ''}
          <label class="label gap-1 py-0"><span class="label-text text-xs">Status</span>
            <select data-status="${esc(bug.bugId)}" class="select select-xs">
              ${STATUSES.map((s) => `<option ${s === bug.status ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
          </label>` : ''}
        </div>
      </div>
    </article>`;
}

// Page numbers for the join pagination: 1 2 ... 9 10 11 ... 99 100 style.
function pageList(total, current) {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = new Set([1, 2, current - 1, current, current + 1, total - 1, total]
    .filter((p) => p >= 1 && p <= total));
  const sorted = [...pages].sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i] - sorted[i - 1] > 1) out.push('...');
    out.push(sorted[i]);
  }
  return out;
}

function renderPagination(totalPages) {
  const current = state.page;
  $('pageInfo').textContent = 'Page ' + current + ' of ' + totalPages;
  $('prevPageBtn').disabled = current <= 1;
  $('nextPageBtn').disabled = current >= totalPages;
  $('pageNumbers').innerHTML = pageList(totalPages, current).map((p) => {
    if (p === '...') return '<span class="join-item btn btn-xs btn-disabled pointer-events-none">...</span>';
    const active = p === current;
    return `<button type="button" class="join-item btn btn-xs${active ? ' btn-primary' : ''}" data-page="${p}"${active ? ' aria-current="page"' : ''}>${p}</button>`;
  }).join('');
}

export function goToPage(page) {
  const total = Math.max(1, Math.ceil(applyFilters().length / state.pageSize));
  state.page = Math.min(Math.max(1, page), total);
  render();
}

export function render() {
  const shownAll = applyFilters();
  const totalPages = Math.max(1, Math.ceil(shownAll.length / state.pageSize));
  if (state.page > totalPages) state.page = totalPages;
  if (state.page < 1) state.page = 1;
  const start = (state.page - 1) * state.pageSize;
  const shown = shownAll.slice(start, start + state.pageSize);

  $('count').textContent = '(' + shownAll.length + ' of ' + state.bugs.length + ')';
  $('empty').textContent = state.bugs.length
    ? 'No bug matches the current filters. Click “Clear filters”.'
    : 'No bug reports yet.';
  $('empty').style.display = shown.length ? 'none' : 'block';
  $('exportLink').href = api.exportUrl(state.filters);
  $('list').innerHTML = shown.map(bugCard).join('');
  renderPagination(totalPages);
}

function bindFilter(id, key, isCheck) {
  const el = $(id);
  if (isCheck) el.checked = !!state.filters[key];
  else el.value = state.filters[key] || '';
  el.addEventListener(isCheck ? 'change' : 'input', () => {
    state.filters[key] = isCheck ? el.checked : el.value;
    state.page = 1;
    saveFilters();
    render();
  });
}

export function wireList({ onEdit, reload }) {
  bindFilter('search', 'q');
  bindFilter('severityFilter', 'severity');
  bindFilter('priorityFilter', 'priority');
  bindFilter('typeFilter', 'type');
  bindFilter('statusFilter', 'status');
  bindFilter('userFilter', 'user');
  bindFilter('unitFilter', 'unit');
  bindFilter('sortSelect', 'sort');
  bindFilter('mineOnly', 'mineOnly', true);

  $('clearFiltersBtn').addEventListener('click', () => {
    resetFilters();
    for (const id of ['search', 'severityFilter', 'priorityFilter', 'typeFilter', 'statusFilter', 'userFilter', 'unitFilter']) {
      $(id).value = '';
    }
    $('sortSelect').value = 'newest';
    $('mineOnly').checked = false;
    render();
  });

  $('expandAllBtn').addEventListener('click', () => {
    applyFilters().forEach((b) => state.expanded.add(b.bugId));
    saveExpanded();
    render();
  });
  $('shrinkAllBtn').addEventListener('click', () => {
    applyFilters().forEach((b) => state.expanded.delete(b.bugId));
    saveExpanded();
    render();
  });

  const pageSizeEl = $('pageSizeSelect');
  if (pageSizeEl) {
    pageSizeEl.value = String(state.pageSize);
    pageSizeEl.addEventListener('change', () => {
      state.pageSize = Math.max(1, parseInt(pageSizeEl.value, 10) || 9);
      state.page = 1;
      render();
    });
  }
  const prevBtn = $('prevPageBtn'), nextBtn = $('nextPageBtn'), numbers = $('pageNumbers');
  if (prevBtn) prevBtn.addEventListener('click', () => goToPage(state.page - 1));
  if (nextBtn) nextBtn.addEventListener('click', () => goToPage(state.page + 1));
  if (numbers) numbers.addEventListener('click', (e) => {
    const page = e.target.getAttribute('data-page');
    if (page) goToPage(parseInt(page, 10));
  });

  $('list').addEventListener('click', async (e) => {
    const toggleId = e.target.getAttribute('data-toggle');
    if (toggleId) {
      if (state.expanded.has(toggleId)) state.expanded.delete(toggleId);
      else state.expanded.add(toggleId);
      saveExpanded();
      render();
      const card = $('bug-' + CSS.escape(toggleId));
      if (card) card.scrollIntoView({ block: 'nearest' });
      return;
    }

    const editId = e.target.getAttribute('data-edit');
    if (editId) {
      const bug = state.bugs.find((b) => b.bugId === editId);
      if (bug) onEdit(bug);
      return;
    }

    const deleteId = e.target.getAttribute('data-delete');
    if (deleteId) {
      if (!confirm('Delete ' + deleteId + ' and its photos? This step cannot be undone.')) return;
      try {
        await api.deleteBug(deleteId);
      } catch (err) {
        alert(err.message);
        return;
      }
      state.expanded.delete(deleteId);
      saveExpanded();
      await reload();
    }
  });

  $('list').addEventListener('change', async (e) => {
    const bugId = e.target.getAttribute('data-status');
    if (!bugId) return;
    try {
      await api.setStatus(bugId, e.target.value);
    } catch (err) {
      alert(err.message);
    }
    await reload();
  });
}

// Re-export sort helpers so store/main do not need to change import paths.
export { SEVERITY_RANK, PRIORITY_RANK };
