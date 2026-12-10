/* Закладки EU WEB: только локальное хранение; переход выполняет callback приложения. */
(function (root) {
  'use strict';
  const KEY = 'eu_location_bookmarks_v1';
  const MODELS = Object.freeze(['Classic', 'ClassicClimateV1', 'ClassicClimateV2', 'ClassicClimateV3', 'ClassicClimateV4']);
  const LIMIT = 200;
  const messages = {
    saved: ['Локация сохранена.', 'Location saved.'], removed: ['Закладка удалена.', 'Bookmark removed.'],
    opened: ['Локация открыта.', 'Location opened.'], invalidPath: ['Некорректный путь локации; переход отменён.', 'Invalid location path; navigation cancelled.'],
    invalidContext: ['Некорректный контекст мира; переход отменён.', 'Invalid world context; navigation cancelled.'],
    requireImport: ['Тот же снимок импортированного мира недоступен. Импортируйте его JSON и сохраните локацию заново; закладка сохранена.', 'The same imported snapshot is unavailable. Import its JSON and save this location again; the bookmark is retained.'],
    storage: ['Локальное хранилище недоступно. Изменения не сохранены.', 'Local storage is unavailable. Changes were not saved.'],
    corrupt: ['Данные закладок повреждены или имеют другую версию. Исходные данные сохранены.', 'Bookmark data is damaged or uses another version. Original data is preserved.'],
    missing: ['Закладка не найдена.', 'Bookmark not found.'], full: ['Достигнут лимит: 200 закладок.', 'The limit of 200 bookmarks has been reached.'],
    navigate: ['Не удалось открыть локацию. Проверьте каталог мира.', 'Could not open the location. Check the world catalog.'],
    busy: ['Дождитесь завершения перехода.', 'Wait for navigation to finish.']
  };
  function pathAPI() {
    if (root.EULocationPath) return root.EULocationPath;
    if (typeof module === 'object' && module.exports) return require('./location-path.js');
    throw new Error('EULocationPath is required');
  }
  function canonical(value) {
    try { const api = pathAPI(), p = api.parsePath(value); return p ? api.formatPath(p) : ''; } catch (_) { return ''; }
  }
  function contextOf(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value) || !MODELS.includes(value.model)
      || typeof value.smesh !== 'boolean' || typeof value.imported !== 'boolean') return null;
    const id = value.snapshotId;
    if (id != null && (typeof id !== 'string' || id.length > 256 || /[\u0000-\u001f\u007f]/.test(id))) return null;
    if (!value.imported && id) return null;
    return { model: value.model, smesh: value.smesh, imported: value.imported, snapshotId: id || null };
  }
  const copy = value => JSON.parse(JSON.stringify(value));
  function validRow(row) {
    return !!row && typeof row === 'object' && typeof row.id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(row.id)
      && typeof row.name === 'string' && row.name.length <= 256 && !/[\u0000-\u001f\u007f]/.test(row.name)
      && typeof row.path === 'string' && !!canonical(row.path) && canonical(row.path) === row.path && !!contextOf(row.context)
      && Number.isSafeInteger(row.createdAt) && row.createdAt >= 0;
  }
  function createStore(options) {
    options = options || {};
    let status = '', navigating = false, sequence = 0;
    function report(code) { status = code; try { if (typeof options.onStatus === 'function') options.onStatus(code); } catch (_) {} return false; }
    function storage() { return options.storage === undefined ? root.localStorage : options.storage; }
    function read() {
      try {
        const raw = storage().getItem(KEY);
        if (raw == null) return [];
        if (raw.length > 2500000) { report('corrupt'); return null; }
        const data = JSON.parse(raw);
        if (!data || data.version !== 1 || !Array.isArray(data.rows) || data.rows.length > LIMIT || !data.rows.every(validRow)
          || new Set(data.rows.map(row => row.id)).size !== data.rows.length) { report('corrupt'); return null; }
        return data.rows.map(row => ({ id: row.id, path: row.path, name: row.name, context: contextOf(row.context), createdAt: row.createdAt }));
      } catch (error) { report(error instanceof SyntaxError ? 'corrupt' : 'storage'); return null; }
    }
    function commit(rows, code) {
      try { storage().setItem(KEY, JSON.stringify({ version: 1, rows })); report(code); return true; }
      catch (_) { return report('storage'); }
    }
    function save(value) {
      if (!value || !canonical(value.path)) return report('invalidPath');
      const path = canonical(value.path), context = contextOf(value.context);
      if (!context) return report('invalidContext');
      const name = typeof value.name === 'string' ? value.name.trim().replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 256) : '';
      const rows = read(); if (!rows) return false;
      const previous = rows.find(row => row.path === path && JSON.stringify(row.context) === JSON.stringify(context));
      if (!previous && rows.length >= LIMIT) return report('full');
      const id = previous ? previous.id : 'b_' + Date.now().toString(36) + '_' + (++sequence).toString(36) + '_' + Math.random().toString(36).slice(2, 12);
      const row = { id, path, name, context, createdAt: previous ? previous.createdAt : Date.now() };
      if (previous) rows[rows.indexOf(previous)] = row; else rows.push(row);
      return commit(rows, 'saved') ? copy(row) : false;
    }
    function list() { const rows = read(); return rows ? copy(rows) : []; }
    function remove(id) {
      const rows = read(); if (!rows) return false;
      const remaining = rows.filter(row => row.id !== id);
      return remaining.length === rows.length ? report('missing') : commit(remaining, 'removed');
    }
    function snapshotAvailable(row) {
      if (!row.context.imported) return true;
      if (!row.context.snapshotId) return false;
      try {
        const handoff = root.EUCatalogHandoff;
        if (!handoff || typeof handoff.load !== 'function') return false;
        const json = handoff.load(row.context.snapshotId);
        if (!json || typeof json !== 'object' || Array.isArray(json) || !Array.isArray(json.systems)) return false;
        const api = pathAPI(), parts = api.parsePath(row.path);
        return api.seed(json.worldSeed == null ? json.seed : json.worldSeed) === parts.seed
          && typeof handoff.modelOf === 'function' && handoff.modelOf(json) === row.context.model
          && !!json.smesharia === row.context.smesh;
      } catch (_) { return false; }
    }
    async function reopen(id, navigate) {
      if (navigating) return report('busy');
      const rows = read(); if (!rows) return false;
      const row = rows.find(item => item.id === id); if (!row) return report('missing');
      const path = canonical(row.path); if (!path) return report('invalidPath');
      const context = contextOf(row.context); if (!context) return report('invalidContext');
      if (!snapshotAvailable(row)) return report('requireImport');
      if (typeof navigate !== 'function') return report('navigate');
      navigating = true;
      try {
        const result = await navigate(pathAPI().parsePath(path), copy(context));
        return result ? (report('opened'), true) : report('navigate');
      } catch (_) { return report('navigate'); }
      finally { navigating = false; }
    }
    return Object.freeze({ save, list, remove, reopen, getStatus: () => status });
  }
  function mount(options) {
    options = options || {};
    const container = options.container;
    if (!container || typeof container.append !== 'function') throw new TypeError('container is required');
    for (const key of ['getPath', 'getName', 'getContext', 'navigate']) if (typeof options[key] !== 'function') throw new TypeError(key + ' is required');
    const doc = container.ownerDocument || root.document, rows = new Map();
    let destroyed = false, busy = false, lastLang = '', statusCode = '';
    const section = doc.createElement('section'), title = doc.createElement('h3'), saveButton = doc.createElement('button');
    const listEl = doc.createElement('ul'), empty = doc.createElement('p'), statusEl = doc.createElement('p');
    section.className = 'eu-bookmarks'; section.setAttribute('data-eu-bookmarks', '');
    saveButton.type = 'button'; saveButton.setAttribute('data-bookmark-action', 'save');
    listEl.className = 'eu-bookmarks__list'; listEl.setAttribute('data-bookmarks-list', '');
    statusEl.className = 'eu-bookmarks__status'; statusEl.setAttribute('role', 'status'); statusEl.setAttribute('aria-live', 'polite'); statusEl.setAttribute('data-bookmarks-status', '');
    section.append(title, saveButton, listEl, empty, statusEl); container.append(section);
    function lang() { try { return root.EUI18N && root.EUI18N.current() === 'en' ? 'en' : 'ru'; } catch (_) { return 'ru'; } }
    function text(ru, en) { return lang() === 'en' ? en : ru; }
    function setText(node, value) { if (node.textContent !== value) node.textContent = value; }
    function nameOf(row) { try { return row.name && root.EUI18N && typeof root.EUI18N.name === 'function' ? String(root.EUI18N.name(row.name)) : row.name || row.path; } catch (_) { return row.name || row.path; } }
    function showStatus(code) { statusCode = code; statusEl.setAttribute('data-status', code); setText(statusEl, messages[code] ? messages[code][lang() === 'en' ? 1 : 0] : ''); }
    const store = createStore({ storage: options.storage, onStatus: showStatus });
    function translate() {
      lastLang = lang(); setText(title, text('Закладки локаций', 'Location bookmarks'));
      setText(saveButton, text('Сохранить локацию', 'Save location')); setText(empty, text('Нет сохранённых локаций.', 'No saved locations.'));
      listEl.setAttribute('aria-label', text('Сохранённые локации', 'Saved locations'));
      for (const item of rows.values()) {
        setText(item.name, nameOf(item.row)); setText(item.open, text('Открыть', 'Open')); setText(item.remove, text('Удалить', 'Remove'));
        item.open.setAttribute('aria-label', text('Открыть: ', 'Open: ') + nameOf(item.row));
        item.remove.setAttribute('aria-label', text('Удалить: ', 'Remove: ') + nameOf(item.row));
      }
      showStatus(statusCode);
    }
    function refresh() {
      if (destroyed) return;
      const data = store.list(), ids = new Set(data.map(row => row.id));
      for (const [id, item] of rows) if (!ids.has(id)) { item.li.remove(); rows.delete(id); }
      for (const row of data) {
        let item = rows.get(row.id);
        if (!item) {
          const li = doc.createElement('li'), name = doc.createElement('strong'), path = doc.createElement('code');
          const open = doc.createElement('button'), remove = doc.createElement('button');
          li.setAttribute('data-bookmark-id', row.id); li.className = 'eu-bookmarks__row';
          name.className = 'eu-bookmarks__name'; path.className = 'eu-bookmarks__path';
          open.type = remove.type = 'button'; open.setAttribute('data-bookmark-action', 'open'); remove.setAttribute('data-bookmark-action', 'remove');
          li.append(name, path, open, remove); listEl.append(li); item = { li, name, path, open, remove }; rows.set(row.id, item);
          open.addEventListener('click', () => { void reopen(row.id); }); remove.addEventListener('click', () => { removeRow(row.id); });
        }
        item.row = row; item.li.setAttribute('data-bookmark-path', row.path); item.li.setAttribute('data-bookmark-model', row.context.model);
        item.li.setAttribute('data-bookmark-smesh', String(row.context.smesh)); item.li.setAttribute('data-bookmark-imported', String(row.context.imported));
        item.li.setAttribute('data-bookmark-snapshot', row.context.snapshotId || ''); setText(item.path, row.path);
      }
      empty.hidden = data.length > 0; translate(); update();
    }
    function update() {
      if (destroyed) return false;
      if (lastLang !== lang()) translate();
      // Обновление кадра не читает storage, не перестраивает строки и не меняет status.
      if (saveButton.disabled !== busy) saveButton.disabled = busy;
      return true;
    }
    function save() {
      if (destroyed || busy) return false;
      let value; try { value = { path: options.getPath(), name: options.getName(), context: options.getContext() }; }
      catch (_) { return showStatus('invalidContext'), false; }
      const result = store.save(value); if (result) refresh(); return result;
    }
    function removeRow(id) { if (destroyed || busy) return false; const result = store.remove(id); if (result) refresh(); return result; }
    async function reopen(id) {
      if (destroyed || busy) return false;
      busy = true; update(); for (const item of rows.values()) item.open.disabled = item.remove.disabled = true;
      try { return await store.reopen(id, options.navigate); }
      finally { busy = false; if (!destroyed) { for (const item of rows.values()) item.open.disabled = item.remove.disabled = false; update(); } }
    }
    const onSave = () => { save(); }, onLang = () => { if (!destroyed) translate(); };
    const onStorage = event => { if (event.key === KEY || event.key === null) refresh(); };
    saveButton.addEventListener('click', onSave);
    if (root.addEventListener) { root.addEventListener('eu-lang', onLang); root.addEventListener('storage', onStorage); }
    refresh();
    return Object.freeze({ element: section, update, refresh, save, list: store.list, remove: removeRow, reopen, getStatus: store.getStatus,
      destroy() { if (destroyed) return; destroyed = true; saveButton.removeEventListener('click', onSave); if (root.removeEventListener) { root.removeEventListener('eu-lang', onLang); root.removeEventListener('storage', onStorage); } section.remove(); rows.clear(); }
    });
  }
  const api = Object.freeze({ STORAGE_KEY: KEY, MODELS, createStore, mount });
  root.EULocationBookmarks = api; if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
