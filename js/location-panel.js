/* Standalone WEBSITE location card. It reads an existing catalog only; it never generates or mutates one.
 *
 * Lead integration:
 *   const panel = EULocationPanel.mount({
 *     container, getCatalog, getSelection, adapter, mapElement,
 *     pointFromEvent, findNearest, onPick, onSelect, getSeed, getTicks
 *   });
 *   panel.update();                 // call after the app's selection changes
 *   panel.selectPoint(point);       // point is [x,y,z] in catalog ly, unless findNearest maps it
 *   panel.armPointSelection(true);  // arm the next map click
 *   panel.getPath(); panel.destroy();
 *
 * adapter follows EUObjectIndex's adapter contract (catalog position/motion/name access).
 * pointFromEvent(event) converts a map click into a point accepted by findNearest; without
 * findNearest, selectPoint expects an [x,y,z] coordinate in the same uncompressed ly space
 * returned by EUObjectIndex.position. The default path grammar is an app/game shared format,
 * not a claim about any third-party application's native path syntax.
 */
(function (root) {
  'use strict';

  const contract=root.EULocationPath||(typeof module==='object'?require('./location-path.js'):null);
  if(!contract)throw new Error('EULocationPath is required');
  const {parsePath,formatPath,encodeSegment}=contract;

  const API = { mount, parsePath, formatPath, encodeSegment, fromEntry:contract.fromEntry, resolve:contract.resolve };
  if (root) root.EULocationPanel = API;
  if (typeof module === 'object' && module.exports) module.exports = API;

  function mount(options) {
    options = options || {};
    const container = options.container;
    if (!container || typeof container.append !== 'function') {
      throw new TypeError('EULocationPanel.mount requires options.container');
    }

    const doc = container.ownerDocument || document;
    const rootEl = doc.createElement('section');
    rootEl.className = 'eu-location-panel';
    rootEl.setAttribute('aria-labelledby', 'eu-location-title');

    const header = doc.createElement('div');
    header.className = 'eu-location-panel__header';
    const flag = doc.createElement('button');
    flag.type = 'button';
    flag.className = 'eu-location-panel__flag';
    flag.setAttribute('aria-label', 'Выбрать точку на карте');
    flag.innerHTML = '<svg viewBox="0 0 24 24" focusable="false"><path d="M5 21V4m1 1h11l-2.5 4L17 13H6"/></svg>';
    const title = doc.createElement('h2');
    title.id = 'eu-location-title';
    header.append(flag, title);

    const previewFrame = doc.createElement('div');
    previewFrame.className = 'eu-location-panel__preview-frame';
    const preview = doc.createElement('canvas');
    preview.className = 'eu-location-panel__preview';
    preview.width = preview.height = 80;
    preview.setAttribute('aria-label', 'Предварительный вид объекта');
    previewFrame.append(preview);

    const nearestRow = doc.createElement('div');
    nearestRow.className = 'eu-location-panel__nearest';
    const nearestLabel = doc.createElement('span');
    nearestLabel.className = 'eu-location-panel__label';
    const nearestName = doc.createElement('strong');
    nearestName.className = 'eu-location-panel__name';
    const distance = doc.createElement('span');
    distance.className = 'eu-location-panel__distance';
    nearestRow.append(nearestLabel, nearestName, distance);

    const actions = doc.createElement('div');
    actions.className = 'eu-location-panel__actions';
    const pickButton = doc.createElement('button');
    pickButton.type = 'button';
    pickButton.className = 'eu-location-panel__pick';
    const copyButton = doc.createElement('button');
    copyButton.type = 'button';
    copyButton.className = 'eu-location-panel__copy';
    actions.append(pickButton, copyButton);

    const status = doc.createElement('p');
    status.className = 'eu-location-panel__status';
    status.setAttribute('aria-live', 'polite');
    const path = doc.createElement('code');
    path.className = 'eu-location-panel__path';
    path.hidden = true;
    const pathControls = doc.createElement('div');
    pathControls.className = 'eu-location-panel__path-controls';
    const pathInput = doc.createElement('input');
    pathInput.type = 'text';
    pathInput.autocomplete = 'off';
    pathInput.spellcheck = false;
    pathInput.maxLength = 8192;
    pathInput.className = 'eu-location-panel__path-input';
    const openButton = doc.createElement('button');
    openButton.type = 'button';
    openButton.className = 'eu-location-panel__open';
    pathControls.append(pathInput, openButton);
    rootEl.append(header, previewFrame, nearestRow, pathControls, status, path, actions);
    container.append(rootEl);

    let state = null;
    let armed = false;
    let destroyed = false;
    let copiedTimer = 0;
    let previewTimer = 0;
    let navigating = false;
    let pathDraft = false;
    const onLang = () => render();
    const mapElement = options.mapElement || options.map || null;

    function lang() {
      try { return root.EUI18N && root.EUI18N.current() === 'en' ? 'en' : 'ru'; }
      catch (_) { return 'ru'; }
    }
    function text(ru, en) { return lang() === 'en' ? en : ru; }
    function displayName(value) {
      if (value == null || value === '') return '—';
      try { return root.EUI18N && root.EUI18N.name ? root.EUI18N.name(String(value)) : String(value); }
      catch (_) { return String(value); }
    }
    function catalog() {
      try { return typeof options.getCatalog === 'function' ? options.getCatalog() : options.catalog || null; }
      catch (_) { return null; }
    }
    function adapter() { return options.adapter || null; }
    function indexFor(cat) {
      const api = root.EUObjectIndex;
      const a = adapter();
      if (!cat || !a || !api || typeof api.index !== 'function') return null;
      try { return api.index(cat, a); } catch (_) { return null; }
    }
    function currentTicks() {
      try {
        if (typeof options.getTicks === 'function') return Number(options.getTicks()) || 0;
        if (adapter() && typeof adapter().ticks === 'function') return Number(adapter().ticks()) || 0;
      } catch (_) { /* use epoch */ }
      return 0;
    }
    function resolveEntry(selection, db, cat) {
      if (!selection || !db) return null;
      if (selection.key && db.byKey.has(selection.key)) return db.byKey.get(selection.key);
      if (selection.entry && selection.entry.key && db.byKey.has(selection.entry.key)) return db.byKey.get(selection.entry.key);
      const system = selection.system || selection.hostSystem;
      if (!system) return null;
      const si = Number.isInteger(selection.si) ? selection.si : cat.systems.indexOf(system);
      if (si < 0) return null;
      let role = selection.role || selection.kind;
      if (role === 'substellar') role = selection.componentId ? 'companion' : 'star';
      let key;
      if (role === 'moon' || selection.moon) {
        const pi = Number.isInteger(selection.pi) ? selection.pi : system.planets.indexOf(selection.planet);
        const moon = selection.moon;
        if (pi < 0 || !moon) return null;
        key = `moon:${si}:${pi}:${moon.index}`;
      } else if (role === 'planet' || selection.planet) {
        const pi = Number.isInteger(selection.pi) ? selection.pi : system.planets.indexOf(selection.planet);
        if (pi < 0) return null;
        key = `planet:${si}:${pi}`;
      } else if (role === 'companion') {
        const id = selection.componentId;
        key = id && id !== 'B' ? `companion:${si}:${id}` : `companion:${si}`;
      } else if (role === 'star') {
        const id = selection.componentId;
        key = id && id !== 'A' ? `companion:${si}:${id}` : `star:${si}`;
      } else {
        key = `system:${si}`;
      }
      return db.byKey.get(key) || null;
    }
    function position(entry, cat) {
      const api = root.EUObjectIndex, a = adapter();
      if (!entry || !api || typeof api.position !== 'function' || !a || !cat) return null;
      try {
        const p = api.position(entry, cat, a, currentTicks());
        if (Array.isArray(p) && p.length >= 3 && p.every(Number.isFinite)) return p;
      } catch (_) { /* imported/partial catalogs may not have positions */ }
      return null;
    }
    function nearestAt(point, cat, db, excludeKey) {
      if (!point || !db || !root.EUObjectIndex || !Array.isArray(point) || point.length !== 3 || !point.every(Number.isFinite)) return null;
      let best = null;
      for (const entry of db.entries) {
        if (entry.key === excludeKey || (entry.role || entry.kind) === 'system') continue;
        const p = position(entry, cat);
        if (!p) continue;
        const d = root.EUObjectIndex.distance(point, p);
        if (Number.isFinite(d) && (!best || d < best.distance)) best = { entry, distance: d };
      }
      return best;
    }
    function resultEntry(result, db) {
      if (!result || !db) return null;
      if (result.entry) return result.entry;
      if (result.key && db.byKey.has(result.key)) return db.byKey.get(result.key);
      return null;
    }
    function pathFor(entry, cat) {
      return contract.fromEntry(entry, cat);
    }
    function formatDistance(value, unit = 'ly') {
      const n = Number(value);
      if (!Number.isFinite(n) || n < 0) return '—';
      const locale = lang() === 'en' ? 'en-US' : 'ru-RU';
      const amount = n > 0 && n < .001 ? n.toExponential(2) : n.toLocaleString(locale, { maximumFractionDigits: 3 });
      if (unit === 'map') return amount + ' ' + text('ед. карты', 'map units');
      return amount + ' ' + text('св. лет', 'ly');
    }
    function drawPreview(entry) {
      const g = preview.getContext('2d');
      if (!g) return;
      const w = preview.width, h = preview.height;
      g.clearRect(0, 0, w, h);
      const kind = entry && (entry.role || entry.kind);
      let color = kind === 'star' || kind === 'companion'
        ? (root.STAR_DATA?.[entry.star]?.color || '#ffe6b0')
        : kind === 'hole' ? '#8d7cff'
          : ({ very_hot:'#c8562e', hot:'#c08050', temperate:'#7fa06a', habitable:'#3f7fc0', cold_habitable:'#a8d8f0', distant:'#6a5a80', gas_giant:'#c8a878' }[entry?.category] || '#78948a');
      const x=w/2,y=h/2,r=27;
      const grad=g.createRadialGradient(x-r*.32,y-r*.36,2,x,y,r);
      grad.addColorStop(0,'#ffffff');grad.addColorStop(.12,color);grad.addColorStop(1,'#101724');
      g.fillStyle=grad;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill();
      if (kind === 'hole') {
        g.globalCompositeOperation='destination-out';g.beginPath();g.arc(x,y,8,0,Math.PI*2);g.fill();g.globalCompositeOperation='source-over';
        g.strokeStyle='rgba(170,139,255,.9)';g.lineWidth=2;g.beginPath();g.arc(x,y,12,0,Math.PI*2);g.stroke();
      } else if (entry && (entry.rings || entry.ringLight && entry.ringLight !== 'none')) {
        g.strokeStyle='rgba(198,220,225,.8)';g.lineWidth=2;g.beginPath();g.ellipse(x,y,r+5,8,-.24,0,Math.PI*2);g.stroke();
      }
      if (typeof options.drawPreview === 'function' && entry) {
        try { options.drawPreview(g, entry, w, h); } catch (_) { /* preview fallback remains visible */ }
      }
    }
    async function openPath(value = pathInput.value) {
      if (destroyed || navigating) return false;
      let cat = catalog(), parts = contract.parsePath(value), db = indexFor(cat);
      let entry = parts && contract.resolve(parts, cat, db);
      if (parts && typeof options.navigatePath === 'function') {
        navigating = true; openButton.disabled = true;
        try { entry = await options.navigatePath(parts); }
        catch (_) { entry = null; }
        finally { navigating = false; }
        cat = catalog(); db = indexFor(cat);
        openButton.disabled = !pathInput.value.trim();
      }
      if (!entry) {
        status.textContent = text('Путь не распознан в текущем каталоге; выбор не изменён.', 'Path is not valid in the current catalog; selection was not changed.');
        return false;
      }
      if (destroyed) return false;
      const p = position(entry, cat);
      state = { locationEntry: entry, nearest: nearestAt(p, cat, db, entry.key) || { entry, distance: 0 }, isPoint: false };
      pathDraft = false;
      pathInput.value = contract.formatPath(parts);
      render();
      if (typeof options.navigatePath !== 'function') {
        try { options.onNavigate && options.onNavigate(entry, parts); } catch (_) { /* consumer callback */ }
      }
      return true;
    }
    function render() {
      if (destroyed) return;
      title.textContent = text('Локация', 'Location');
      flag.setAttribute('aria-label', text('Выбрать точку на карте', 'Pick a point on the map'));
      openButton.textContent = text('Перейти', 'Go');
      openButton.setAttribute('aria-label', text('Перейти по пути локации', 'Open location path'));
      pathInput.setAttribute('aria-label', text('Путь локации', 'Location path'));
      pathInput.placeholder = text('[сид/MilkyWay/…]', '[seed/MilkyWay/…]');
      nearestLabel.textContent = text('Ближайший объект', 'Nearest object');
      pickButton.textContent = armed ? text('Нажмите на карту…', 'Click the map…') : text('Выбрать точку на карте', 'Pick a map point');
      pickButton.setAttribute('aria-pressed', String(armed));
      flag.setAttribute('aria-pressed', String(armed));
      copyButton.textContent = text('Скопировать', 'Copy');
      const cat = catalog();
      const nearest = state && state.nearest;
      const e = nearest && nearest.entry;
      nearestName.textContent = e ? displayName(e.name) : text('Не выбрано', 'No point selected');
      distance.textContent = nearest ? formatDistance(nearest.distance, nearest.distanceUnit) : '—';
      const locationEntry = state && state.locationEntry;
      const locationPath = pathFor(locationEntry, cat);
      drawPreview(locationEntry);
      preview.setAttribute('aria-label', locationEntry ? text('Предварительный вид: ', 'Preview: ') + displayName(locationEntry.name) : text('Предварительный вид объекта', 'Object preview'));
      path.textContent = locationPath;
      path.hidden = !locationPath;
      // Перевод, перерисовка и смена фокуса не стирают незавершённый ввод.
      if (!pathDraft) pathInput.value = locationPath || '';
      copyButton.disabled = !locationPath;
      openButton.disabled = navigating || !pathInput.value.trim();
      pickButton.disabled = !mapElement && typeof options.onPick !== 'function';
      rootEl.classList.toggle('is-armed', armed);
      if (!locationPath && e) status.textContent = text('Не удалось составить путь локации для выбранного объекта.', 'Could not build a location path for this object.');
      else if (!e) status.textContent = text('Выберите объект или точку на карте.', 'Select an object or a point on the map.');
      else if (state && state.isPoint) status.textContent = text('Путь ближайшего каталожного объекта.', 'Path of the nearest catalog object.');
      else status.textContent = '';
    }
    function update(selection) {
      if (destroyed) return null;
      const cat = catalog();
      const db = indexFor(cat);
      const chosen = selection === undefined && typeof options.getSelection === 'function' ? options.getSelection() : selection;
      const entry = resolveEntry(chosen, db, cat);
      const p = position(entry, cat);
      state = entry ? { locationEntry: entry, nearest: nearestAt(p, cat, db, entry.key) || { entry, distance: 0 }, isPoint: false } : null;
      render();
      return state;
    }
    function selectPoint(point) {
      if (destroyed) return null;
      const cat = catalog();
      const db = indexFor(cat);
      if (!db) return null;
      // Только явный выбор точки использует экранный адаптер; расстояния между
      // объектами всегда считаются выше в физических световых годах каталога.
      const pointValue = Array.isArray(point) ? point : point && [point.x, point.y ?? 0, point.z];
      let found = null;
      if (typeof options.findNearest === 'function') {
        try { found = options.findNearest(pointValue, { catalog: cat, index: db, adapter: adapter(), ticks: currentTicks(), excludeKey: null }); }
        catch (_) { return null; }
      } else found = nearestAt(pointValue, cat, db, null);
      const entry = resultEntry(found, db);
      if (!entry || !Number.isFinite(Number(found.distance)) || Number(found.distance) < 0) return null;
      state = { locationEntry: entry, nearest: { entry, distance: Number(found.distance), distanceUnit: found.distanceUnit }, isPoint: true, point };
      render();
      try { options.onSelect && options.onSelect(entry, { point, path: pathFor(entry, cat) }); } catch (_) { /* consumer callback */ }
      return state;
    }
    function armPointSelection(value = true) {
      armed = !!value;
      render();
      return armed;
    }
    function mapClick(event) {
      if (!armed || destroyed) return;
      armed = false;
      let point = null;
      try { if (typeof options.pointFromEvent === 'function') point = options.pointFromEvent(event); } catch (_) { point = null; }
      if (point != null) {
        selectPoint(point);
        return;
      }
      // Without a coordinate resolver, use the app's just-updated clicked-object selection.
      const commitSelection = () => update(typeof options.getSelection === 'function' ? options.getSelection() : undefined);
      if (typeof root.queueMicrotask === 'function') root.queueMicrotask(commitSelection);
      else Promise.resolve().then(commitSelection);
    }
    async function copyPath() {
      const value = path.textContent;
      if (!value || copyButton.disabled) return false;
      try {
        if (root.navigator && root.navigator.clipboard && typeof root.navigator.clipboard.writeText === 'function') {
          await root.navigator.clipboard.writeText(value);
        } else {
          const input = doc.createElement('textarea');
          input.value = value; input.setAttribute('readonly', '');
          input.style.position = 'fixed'; input.style.opacity = '0';
          doc.body.append(input); input.select();
          const ok = doc.execCommand && doc.execCommand('copy');
          input.remove();
          if (!ok) throw new Error('Clipboard unavailable');
        }
        status.textContent = text('Путь скопирован.', 'Location path copied.');
        clearTimeout(copiedTimer);
        copiedTimer = setTimeout(render, 1800);
        return true;
      } catch (_) {
        status.textContent = text('Не удалось скопировать. Выделите путь ниже.', 'Copy failed. Select the path below.');
        path.hidden = false;
        return false;
      }
    }

    const api = {
      element: rootEl,
      update,
      selectPoint,
      openPath,
      copyPath,
      isArmed: () => armed,
      armPointSelection,
      getLocation: () => state,
      getPath: () => pathFor(state && state.locationEntry, catalog()),
      destroy() {
        if (destroyed) return;
        destroyed = true;
        clearTimeout(copiedTimer);
        clearInterval(previewTimer);
        flag.removeEventListener('click', togglePick);
        pickButton.removeEventListener('click', togglePick);
        openButton.removeEventListener('click', go);
        pathInput.removeEventListener('keydown', inputKey);
        pathInput.removeEventListener('input', inputChange);
        copyButton.removeEventListener('click', copyPath);
        if (mapElement) mapElement.removeEventListener('click', mapClick);
        if (root.removeEventListener) root.removeEventListener('eu-lang', onLang);
        rootEl.remove();
      }
    };
    function togglePick() {
      armPointSelection(!armed);
      if (typeof options.onPick === 'function') options.onPick({ arm: armed, panel: api });
    }
    const go = () => { void openPath(); };
    const inputKey = event => { if (event.key === 'Enter') { event.preventDefault(); go(); } };
    const inputChange = () => { pathDraft = true; openButton.disabled = navigating || !pathInput.value.trim(); };
    flag.addEventListener('click', togglePick);
    pickButton.addEventListener('click', togglePick);
    openButton.addEventListener('click', go);
    pathInput.addEventListener('keydown', inputKey);
    pathInput.addEventListener('input', inputChange);
    previewTimer = setInterval(() => { if (!container.hidden && state) drawPreview(state.locationEntry); }, 160);
    copyButton.addEventListener('click', copyPath);
    if (mapElement && typeof mapElement.addEventListener === 'function') mapElement.addEventListener('click', mapClick);
    if (root.addEventListener) root.addEventListener('eu-lang', onLang);
    update();
    return api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
