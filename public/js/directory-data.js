// Loads the page filters (user, unit) and the tested-user pickers from the server directory.
import { $, fillSelect } from './dom.js';
import { api } from './api.js';
import { state, knownUnitNames } from './store.js';
import { fillTestedSelectors } from './tested.js';

function userOptions() {
  const seen = new Set();
  return (state.directory.users || [])
    .map((u) => ({ value: u.name, label: u.name + (u.unit ? ' — ' + u.unit : '') }))
    .filter((item) => {
      if (seen.has(item.value)) return false;
      seen.add(item.value);
      return true;
    });
}

export async function loadDirectory() {
  try {
    state.directory = await api.directory();
  } catch (_) { return; }
  fillSelect($('userFilter'), userOptions(), 'All users', state.filters.user);
  fillSelect($('unitFilter'), knownUnitNames().map((n) => ({ value: n, label: n })), 'All units', state.filters.unit);
  fillTestedSelectors();
}
