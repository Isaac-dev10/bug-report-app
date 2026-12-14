// One shared store for the bug report page. Saved filters and open cards stay in localStorage.

// The Users & Units page writes this key, then the bug page reads it.
export const PICK_KEY = 'tms_picked_tester';

const DEFAULT_FILTERS = {
  q: '', severity: '', priority: '', type: '', status: '',
  user: '', unit: '', sort: 'newest', mineOnly: false,
};

function readJson(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || 'null');
    return value == null ? fallback : value;
  } catch (_) { return fallback; }
}

export const state = {
  currentUser: null,
  bugs: [],
  directory: { users: [], units: [] },
  editingId: null,
  expanded: new Set(readJson('tms_expanded', [])),
  filters: Object.assign({ ...DEFAULT_FILTERS }, readJson('tms_filters', {})),
  page: 1,
  pageSize: 9,
};

export function saveFilters() {
  localStorage.setItem('tms_filters', JSON.stringify(state.filters));
}
export function resetFilters() {
  Object.assign(state.filters, DEFAULT_FILTERS);
  state.page = 1;
  saveFilters();
}
export function saveExpanded() {
  localStorage.setItem('tms_expanded', JSON.stringify([...state.expanded]));
}

export function directoryUser(username) {
  const name = String(username || '').toLowerCase();
  return (state.directory.users || []).find((u) => u.username === name) || null;
}

// All users picked for a bug. New bugs keep the full list. Old bugs have one user.
export function bugUsers(bug) {
  if (bug && Array.isArray(bug.testedUsers) && bug.testedUsers.length) return bug.testedUsers;
  if (!bug) return [];
  const found = directoryUser(bug.username || bug.createdByUsername);
  if (found) return [found];
  const name = bug.user || bug.createdBy || '';
  return name ? [{ username: bug.username || '', name, unit: bug.unit || '' }] : [];
}

export function bugUserNames(bug) {
  return bugUsers(bug).map((u) => u.name).filter(Boolean);
}

export function bugUnits(bug) {
  const units = bugUsers(bug).map((u) => u.unit).filter(Boolean);
  if (bug && bug.unit) units.push(...String(bug.unit).split(',').map((s) => s.trim()).filter(Boolean));
  return [...new Set(units)];
}

export function bugUser(bug) {
  const names = bugUserNames(bug);
  return names.length ? names.join(', ') : (bug ? (bug.user || bug.createdBy || '') : '');
}

export function bugUnit(bug) {
  return bugUnits(bug).join(', ');
}

export function isMine(bug) {
  const user = state.currentUser;
  if (!user) return false;
  const owner = bug.testerUsername || bug.createdByUsername;
  if (owner) return owner === user.username;
  if (bug.username) return bug.username === user.username;
  return bugUser(bug).trim().toLowerCase() === String(user.name).trim().toLowerCase();
}

// All unit names we know: website list, bugs on disk and the platform fallback.
export function knownUnitNames() {
  const names = (state.directory.units || []).map((u) => u.name)
    .concat((state.directory.users || []).map((u) => u.unit).filter(Boolean))
    .concat(state.bugs.map((b) => bugUnit(b)).filter(Boolean));
  return [...new Set(names)];
}
