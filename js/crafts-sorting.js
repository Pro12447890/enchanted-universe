/* Recipe catalogue sorting and device-local opens. No telemetry or global statistics. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.EUCraftSorting = api;
})(typeof globalThis === 'undefined' ? this : globalThis, function () {
  'use strict';
  const KEY = 'eu.crafts.catalogue.v1';
  const MODES = Object.freeze(['recommended', 'name-asc', 'name-desc', 'type', 'popular-local']);
  const MAX_COUNT = 1000000000;
  const validId = id => typeof id === 'string' && id.length > 0 && id.length <= 300 && !['__proto__', 'prototype', 'constructor'].includes(id);
  const validCount = n => Number.isSafeInteger(n) && n >= 0 && n <= MAX_COUNT;
  const fresh = () => ({ version: 1, sort: 'recommended', opens: Object.create(null) });
  function decode(raw) {
    const state = fresh();
    if (typeof raw !== 'string' || raw.length > 1000000) return state;
    try {
      const value = JSON.parse(raw);
      if (!value || value.version !== 1 || typeof value !== 'object' || Array.isArray(value)) return state;
      if (MODES.includes(value.sort)) state.sort = value.sort;
      if (value.opens && typeof value.opens === 'object' && !Array.isArray(value.opens)) {
        for (const [id, n] of Object.entries(value.opens)) if (validId(id) && validCount(n)) state.opens[id] = n;
      }
    } catch (_) { /* Missing/malformed state starts with honest zero counts. */ }
    return state;
  }
  function createStore(storageProvider) {
    let storage, state = fresh();
    try { storage = storageProvider ? storageProvider() : null; if (storage) state = decode(storage.getItem(KEY)); }
    catch (_) { storage = null; }
    function save() {
      if (!storage) return;
      try { storage.setItem(KEY, JSON.stringify(state)); }
      catch (_) { storage = null; } // Keep this session's real actions in memory.
    }
    return Object.freeze({
      sort: () => state.sort,
      setSort(mode) { if (!MODES.includes(mode)) return false; state.sort = mode; save(); return true; },
      count: id => validId(id) ? state.opens[id] || 0 : 0,
      recordOpen(id) {
        if (!validId(id)) return false;
        state.opens[id] = Math.min(MAX_COUNT, (state.opens[id] || 0) + 1); save(); return true;
      },
      snapshot: () => ({ version: 1, sort: state.sort, opens: { ...state.opens } }),
      persistent: () => Boolean(storage)
    });
  }
  function recipeId(entry) {
    // Exported recipe ID, never list position or translated output name.
    return validId(entry?.recipe?.id) ? entry.recipe.id : null;
  }
  function compareText(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
  function sortEntries(entries, options) {
    const { mode = 'recommended', language = 'ru', name, typeName, priority, count } = options;
    const collator = new Intl.Collator(language === 'en' ? 'en-US' : 'ru-RU', { sensitivity: 'base', numeric: true });
    const tie = (a, b) => compareText(recipeId(a) || '', recipeId(b) || '') || a.index - b.index;
    const recommended = (a, b) => priority(a.recipe) - priority(b.recipe) || a.index - b.index;
    const byName = (a, b) => collator.compare(name(a.recipe.result.id), name(b.recipe.result.id));
    return entries.slice().sort((a, b) => {
      if (mode === 'name-asc') return byName(a, b) || tie(a, b);
      if (mode === 'name-desc') return -byName(a, b) || tie(a, b);
      if (mode === 'type') return collator.compare(typeName(a.recipe), typeName(b.recipe)) || byName(a, b) || tie(a, b);
      if (mode === 'popular-local') return count(recipeId(b)) - count(recipeId(a)) || recommended(a, b);
      return recommended(a, b);
    });
  }
  return Object.freeze({ KEY, MODES, MAX_COUNT, createStore, sortEntries, recipeId });
});
