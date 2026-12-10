/* A read-only physical XZ map. Positions and radii share one linear pixels/LY scale.
 * Floating coordinates keep catalog centers separate from small system-relative offsets.
 * No generator, saved-catalog, orbital-mode, or primary-map writes. */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.EUPhysicalMapView = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
  'use strict';
  const KM_PER_LY = 9460730472580.8, KM_PER_AU = 149597870.7;
  const KM_PER_PC = KM_PER_AU * 648000 / Math.PI, MAX_PIXELS_PER_KM = 1000;
  const zero = () => [0, 0, 0], finite3 = p => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);
  const role = e => e.role || e.kind;
  const compactEntry = e => !!e && ['compact_host', 'compact_planet', 'compact_moon'].includes(role(e));
  function compactViewAPI() { return root.EUCompactHostView || (typeof require === 'function' ? require('./compact-host-view.js') : null); }
  const horizon = e => role(e) === 'hole' || role(e) === 'attachment'
    && ['micro_black_hole', 'black_hole'].includes(e.profile?.kind || e.attachment?.profile?.kind || e.star);
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  function stellarDisplayAPI() { return root.EUStellarDisplay || (typeof require === 'function' ? require('./stellar-display.js') : null); }
  function indexAPI() { return root.EUObjectIndex || (typeof require === 'function' ? require('./object-index.js') : null); }
  const unitKilometres = { km: 1, au: KM_PER_AU, ly: KM_PER_LY, pc: KM_PER_PC };
  function radiusKm(entry) {
    // Indexed physical dimensions only: a black hole uses its horizon radius, never a luminous marker radius.
    const indexed = entry?.radiusKm;
    if (Number.isFinite(indexed) && indexed > 0) return indexed;
    if (role(entry) === 'hole' && Number.isFinite(entry?.rs) && entry.rs > 0) return entry.rs;
    const attachmentRadius = role(entry) === 'attachment' ? entry.profile?.radiusKm ?? entry.attachment?.profile?.radiusKm : null;
    return Number.isFinite(attachmentRadius) && attachmentRadius > 0 ? attachmentRadius : null;
  }
  function difference(a, b) {
    return a.center.map((v, i) => (v - b.center[i]) + (a.local[i] - b.local[i]));
  }
  function cameraPoint(camera) {
    return { center: camera.origin, local: [camera.offset[0] + camera.x, camera.offset[1], camera.offset[2] + camera.y] };
  }
  function project(point, camera, width, height) {
    // Subtract local values independently: never round a tiny AU term into a large LY center.
    const x = (point.center[0] - camera.origin[0]) + (point.local[0] - camera.offset[0]) - camera.x;
    const z = (point.center[2] - camera.origin[2]) + (point.local[2] - camera.offset[2]) - camera.y;
    return { x: width / 2 + x * camera.z, y: height / 2 + z * camera.z };
  }
  function limits(radiusLy, width, height) {
    const radius = Math.max(1 / KM_PER_LY, Number(radiusLy) || 0), diagonal = Math.hypot(width, height) / 2;
    return { radiusLy: radius, maxDistanceLy: 10 * radius,
      minZoom: Math.max(1e-250, diagonal / (10 * radius)), maxZoom: KM_PER_LY * MAX_PIXELS_PER_KM };
  }
  function boundCamera(camera, bounds, width, height) {
    const z = clamp(Number.isFinite(camera.z) ? camera.z : bounds.minZoom, bounds.minZoom, bounds.maxZoom);
    const next = { ...camera, origin: [...camera.origin], offset: [...camera.offset],
      x: Number.isFinite(camera.x) ? camera.x : 0, y: Number.isFinite(camera.y) ? camera.y : 0, z };
    const half = Math.hypot(width, height) / (2 * z), available = Math.max(0, bounds.maxDistanceLy - half);
    const p = cameraPoint(next), absolute = p.center.map((v, i) => v + p.local[i]), r = Math.hypot(...absolute);
    if (r > available && r > 0) {
      next.origin = absolute.map(v => v * available / r); next.offset = zero(); next.x = next.y = 0;
    }
    return next;
  }
  function zoomAt(camera, width, height, x, y, factor, bounds) {
    const z = clamp(camera.z * factor, bounds.minZoom, bounds.maxZoom);
    const dx = x - width / 2, dy = y - height / 2;
    // Rebase at the anchor before increasing precision; keep sub-pixel residuals out of large offsets.
    return { ...camera, offset: [camera.offset[0] + camera.x + dx / camera.z,
      camera.offset[1], camera.offset[2] + camera.y + dy / camera.z], x: -dx / z, y: -dy / z, z };
  }
  function unitFor(km) {
    const d = Math.abs(km);
    return d >= 10 * KM_PER_PC ? { key: 'pc', km: KM_PER_PC }
      : d >= .1 * KM_PER_LY ? { key: 'ly', km: KM_PER_LY }
      : d >= .01 * KM_PER_AU ? { key: 'au', km: KM_PER_AU } : { key: 'km', km: 1 };
  }
  function formatDistanceAs(km, unit, russian = false) {
    const divisorKm = unitKilometres[unit] || 1;
    const labels = russian ? { km: 'км', au: 'а.е.', ly: 'св. лет', pc: 'пк' }
      : { km: 'km', au: 'AU', ly: 'ly', pc: 'pc' };
    if (!Number.isFinite(km)) return '—';
    const n = km / divisorKm, abs = Math.abs(n), divisor = abs >= 1e6 ? 1e6 : abs >= 1e3 ? 1e3 : 1;
    const number = abs > 0 && abs < .01 ? n.toExponential(2).replace('.', russian ? ',' : '.')
      : (n / divisor).toLocaleString(russian ? 'ru-RU' : 'en-US',
        { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false });
    return number + (divisor === 1e6 ? 'M' : divisor === 1e3 ? 'K' : '') + ' ' + labels[unit];
  }
  function formatDistance(km, russian = false) {
    return formatDistanceAs(km, unitFor(km).key, russian);
  }
  function niceStep(km) {
    const u = unitFor(km), value = Math.max(1e-12, km / u.km), decade = 10 ** Math.floor(Math.log10(value));
    const f = value / decade;
    return (f < Math.sqrt(5) ? 1 : f < Math.sqrt(50) ? 5 : 10) * decade * u.km;
  }
  function gridAtStep(camera, width, height, requestedStepKm) {
    let stepKm = Math.max(1e-12, Number(requestedStepKm) || 1), spacing = stepKm / KM_PER_LY * camera.z;
    // Shared stride keeps both axes square even on unusually wide viewports.
    const stride = Math.max(1, Math.ceil(Math.max(width, height) / (spacing * 96)));
    stepKm *= stride; spacing *= stride;
    const originX = width / 2 - camera.x * camera.z, originY = height / 2 - camera.y * camera.z;
    const lines = [];
    for (const [axis, origin, extent] of [['x', originX, width], ['y', originY, height]]) {
      const first = Math.ceil(-origin / spacing), last = Math.floor((extent - origin) / spacing);
      for (let n = first; n <= last; n++) lines.push({ axis, px: origin + n * spacing, major: n === 0 });
    }
    return { lines, stepKm, spacingPx: spacing };
  }
  function gridLayers(camera, width, height, fromStepKm, toStepKm, progress) {
    const to = gridAtStep(camera, width, height, toStepKm);
    if (!(fromStepKm > 0) || fromStepKm === toStepKm || progress >= 1) return [{ ...to, alpha: 1 }];
    const p = clamp(Number(progress) || 0, 0, 1), from = gridAtStep(camera, width, height, fromStepKm);
    if (p <= 0) return [{ ...from, alpha: 1 }];
    return [{ ...from, alpha: 1 - p }, { ...to, alpha: p }];
  }
  function grid(camera, width, height) {
    const targetStepKm = niceStep(100 * KM_PER_LY / camera.z), layer = gridAtStep(camera, width, height, targetStepKm);
    return { ...layer, rulerKm: 100 * KM_PER_LY / camera.z };
  }
  function createScene(catalog, adapter, ticks = 0) {
    const I = indexAPI();
    if (!I || !catalog || !Array.isArray(catalog.systems)) throw Error('Physical catalog unavailable');
    const db = I.index(catalog, adapter), groups = new Map(), localRefs = new Map();
    const localCatalog = { ...catalog }, centers = new Map();
    for (const entry of db.entries) {
      if (entry.system && !groups.has(entry.system)) {
        const system = entry.system, ref = db.byKey.get('system:' + entry.si);
        const center = I.position(ref, catalog, adapter, ticks);
        if (!finite3(center)) continue;
        const localSystem = { ...system, positionLy: { x: 0, y: 0, z: 0 } };
        centers.set(system, center);
        groups.set(system, { entry: ref, entries: [], center, localSystem, extent: 0 });
      }
      const group = entry.system && groups.get(entry.system);
      if (group) { group.entries.push(entry); localRefs.set(entry.key, { ...entry, system: group.localSystem }); }
    }
    let cacheTicks = null, cacheRealistic = null, partsCache = new Map();
    function parts(entry, time = ticks) {
      if (!entry) return null;
      const realistic = root.EUOrbits?.isRealistic ? root.EUOrbits.isRealistic() : true;
      if (time !== cacheTicks || realistic !== cacheRealistic) { partsCache = new Map(); cacheTicks = time; cacheRealistic = realistic; }
      // Compact views validate the actual live-host stamp even at an unchanged clock.
      if (compactEntry(entry)) return typeof I.compactParts === 'function'
        ? I.compactParts(entry, catalog, adapter, time, realistic) : null;
      if (partsCache.has(entry.key)) return partsCache.get(entry.key);
      let point = null;
      if (role(entry) === 'attachment' && typeof I.attachmentParts === 'function') {
        const split = I.attachmentParts(entry, catalog, adapter, time, realistic);
        if (split && finite3(split.center) && finite3(split.local)) point = { center: split.center, local: split.local };
      } else if (role(entry) === 'hole') {
        const p = I.position(entry, catalog, adapter, time);
        if (finite3(p)) point = { center: p, local: zero() };
      } else if (centers.has(entry.system)) {
        const p = I.position(localRefs.get(entry.key), localCatalog, adapter, time);
        if (finite3(p)) point = { center: centers.get(entry.system), local: p };
      }
      partsCache.set(entry.key, point); return point;
    }
    const attachmentEnvelopeLy = entry => {
      const orbit = entry?.attachment?.orbit;
      const apoAu = Number(orbit?.semiMajorAu) * (1 + (Number(orbit?.eccentricity) || 0));
      return role(entry) === 'attachment' && Number.isFinite(apoAu) && apoAu > 0
        ? apoAu * (I.AU_LY || 1 / 63241.07708427) : 0;
    };
    let radiusLy = 1 / KM_PER_LY;
    for (const entry of db.entries) {
      const p = parts(entry), r = (radiusKm(entry) || 0) / KM_PER_LY, envelope = compactEntry(entry)
        ? compactViewAPI().extentKm(entry, catalog) / KM_PER_LY : attachmentEnvelopeLy(entry);
      if (!p) continue;
      radiusLy = Math.max(radiusLy, Math.hypot(...p.center) + Math.hypot(...p.local) + r + envelope);
      const group = groups.get(entry.system);
      if (group) group.extent = Math.max(group.extent, Math.hypot(...p.local) + r + envelope);
    }
    // Retain an orbit envelope for culling throughout a simulation, including apocentres.
    for (const group of groups.values()) {
      const h = group.entry.system.stellarHierarchy;
      const stellar = h && root.EUHierarchy ? root.EUHierarchy.radius(h, h.root) * I.AU_LY : 0;
      group.extent = Math.max(group.extent, stellar);
      for (const entry of group.entries) if (role(entry) === 'planet') {
        const p = entry.planet, orbit = p.orbitData || p.orbitalElements;
        const apo = orbit ? orbit.semiMajorAxisAu * (1 + (orbit.eccentricity || 0)) : p.orbitAu * 2;
        const moonExtent = group.entries.filter(e => e.planet === p && e.moon).reduce((r, e) =>
          Math.max(r, (e.moon.distanceKm + (radiusKm(e) || 0)) / KM_PER_LY), 0);
        group.extent = Math.max(group.extent, stellar + (Number(apo) || 0) * I.AU_LY + moonExtent);
      }
      radiusLy = Math.max(radiusLy, Math.hypot(...group.center) + group.extent);
    }
    function find(value) {
      if (!value) return null;
      const direct = db.byKey.get(typeof value === 'string' ? value : value.key);
      if (typeof value === 'string') return direct || null;
      if (compactEntry(value)) return direct && compactEntry(direct) && role(direct) === role(value)
        && direct.compactRecord === value.compactRecord && direct.planet === value.planet
        && direct.moon === value.moon && direct.profile === value.profile ? direct : null;
      if (value.system && !catalog.systems.includes(value.system)) return null;
      if (value.planet && !value.system?.planets.includes(value.planet)) return null;
      if (direct) {
        if (value.hole && value.hole !== direct.hole || value.attachment && value.attachment !== direct.attachment) return null;
        return direct;
      }
      return db.entries.find(e => e.system === value.system && role(e) === role(value)
        && (!value.planet || value.planet === e.planet) && (!value.moon || value.moon.index === e.moon?.index)
        && (!value.componentId || e.componentId === value.componentId)) || null;
    }
    function nearest(entry, time) {
      const p = parts(entry, time); if (!p) return null;
      let best = null;
      for (const other of db.entries) {
        if (other === entry || role(other) === 'system') continue;
        const q = parts(other, time); if (!q) continue;
        const distanceKm = Math.hypot(...difference(q, p)) * KM_PER_LY;
        if (!best || distanceKm < best.distanceKm) best = { entry: other, distanceKm,
          surfaceGapKm: Math.max(0, distanceKm - (radiusKm(entry) || 0) - (radiusKm(other) || 0)) };
      }
      return best;
    }
    function compactExtent(entry, time = ticks) {
      const p = parts(entry, time); if (!p || !compactEntry(entry)) return 0;
      let extent = 0;
      for (const other of db.entries) if (compactEntry(other) && other.rootKey === entry.rootKey) {
        const q = parts(other, time); if (!q) continue;
        extent = Math.max(extent, Math.hypot(...difference(q, p)) + (radiusKm(other) || 0) / KM_PER_LY);
      }
      return extent;
    }
    return { catalog, adapter, db, groups, radiusLy, parts, find, nearest, compactExtent };
  }
  function mount(options) {
    const doc = root.document;
    if (!doc) throw Error('Physical map requires a document');
    for (const key of ['getCatalog', 'getAdapter', 'getTicks']) if (typeof options?.[key] !== 'function') throw Error('Missing ' + key);
    const node = (tag, cls, parent) => { const n = doc.createElement(tag); if (cls) n.className = cls; parent?.append(n); return n; };
    const section = node('section', 'eu-physical-map', doc.body); section.hidden = true; section.setAttribute('aria-label', 'Physical map');
    const canvas = node('canvas', 'eu-physical-map__canvas', section); canvas.tabIndex = 0;
    const ctx = canvas.getContext('2d');
    const bar = node('div', 'eu-physical-map__bar', section), heading = node('div', 'eu-physical-map__heading', bar);
    const title = node('strong', '', heading), subtitle = node('small', '', heading);
    function button(action, parent = bar) { const b = node('button', '', parent); b.type = 'button'; b.dataset.physicalAction = action; return b; }
    const backButton = button('back'), galaxyButton = button('galaxy'), browseButton = button('browse'), gridButton = button('grid'), closeButton = button('close');
    const zoom = node('div', 'eu-physical-map__zoom', section), plus = button('zoom-in', zoom), minus = button('zoom-out', zoom);
    const hud = node('div', 'eu-physical-map__hud', section), scaleOldText = node('span', 'eu-physical-map__scale-old', hud), scaleText = node('span', 'eu-physical-map__scale', hud), cursorText = node('span', 'eu-physical-map__cursor', hud), stepOldText = node('span', 'eu-physical-map__step-old', hud), stepText = node('span', 'eu-physical-map__step', hud);
    scaleOldText.setAttribute('aria-hidden', 'true'); stepOldText.setAttribute('aria-hidden', 'true');
    const inspector = node('aside', 'eu-physical-map__selection', section); inspector.hidden = true;
    const selectedTitle = node('strong', '', inspector), selectedFacts = node('p', '', inspector), nearestText = node('p', '', inspector);
    const actions = node('div', 'eu-physical-map__actions', inspector), fitButton = button('fit', actions), systemButton = button('system', actions), parentButton = button('parent', actions), detailButton = button('details', actions);
    const browser = node('div', 'eu-physical-map__browser', section); browser.hidden = true;
    const search = node('input', '', browser); search.type = 'search';
    const results = node('div', 'eu-physical-map__results', browser), more = button('more', browser);
    const empty = node('p', 'eu-physical-map__empty', section), hint = node('p', 'eu-physical-map__hint', section);
    let scene = null, adapter = null, catalog = null, selected = null, follow = null, lastFocus = null;
    let camera = { origin: zero(), offset: zero(), x: 0, y: 0, z: 1 }, width = 1, height = 1;
    let opened = false, showGrid = true, raf = 0, lastDraw = -Infinity, lastHud = -Infinity, lastLayout = -Infinity, previousFocus = null;
    let pointer = null, history = [], rows = [], state = null, searchLimit = 80, searchRows = [], latestError = '';
    let previousGridStepKm = null, gridTransition = null, previousRulerUnit = null, rulerTransition = null;
    function setSelected(entry) {
      const previousKey = selected?.key ?? null, nextKey = entry?.key ?? null;
      selected = entry || null;
      if (previousKey !== nextKey) options.onSelectionChange?.(selected);
    }
    const ru = () => !!options.isRussian?.(), name = e => String(adapter?.name?.(e?.name) || e?.name || '');
    const label = (a, b) => ru() ? a : b;
    function texts() {
      title.textContent = label('Физический масштаб', 'Physical scale'); subtitle.textContent = label('Плоскость XZ · глубина Y скрыта', 'XZ plane · Y depth hidden');
      for (const [b, a, c] of [[backButton, '← Назад', '← Back'], [galaxyButton, 'Галактика', 'Galaxy'], [browseButton, 'Объекты', 'Objects'],
        [gridButton, 'Сетка', 'Grid'], [closeButton, 'Условный вид', 'Conditional view'], [fitButton, 'К телу', 'Fit body'],
        [systemButton, 'Система', 'System'], [parentButton, 'Планета', 'Parent planet'], [detailButton, 'Карточка', 'Details'], [more, 'Ещё', 'More']]) b.textContent = label(a, c);
      plus.textContent = '+'; minus.textContent = '−'; plus.setAttribute('aria-label', label('Приблизить', 'Zoom in')); minus.setAttribute('aria-label', label('Отдалить', 'Zoom out'));
      search.placeholder = label('Найти систему, звезду, планету или луну…', 'Find a system, star, planet or moon…'); search.setAttribute('aria-label', search.placeholder);
      canvas.setAttribute('aria-label', label('Физическая карта XZ. Перетаскивание, колесо или щипок — навигация. Стрелки — сдвиг, плюс и минус — масштаб.',
        'Physical XZ map. Drag, wheel or pinch to navigate. Arrow keys pan, plus and minus zoom.'));
      hint.textContent = label('Тонкий крест — неразрешённый объект. Диски и расстояния имеют один масштаб.', 'Thin crosses mark unresolved objects. Disks and distances use one scale.');
      gridButton.setAttribute('aria-pressed', String(showGrid)); backButton.disabled = history.length === 0;
    }
    function visibleRect(selector) {
      const n = doc.querySelector(selector); if (!n || n.hidden || root.getComputedStyle(n).display === 'none') return null;
      const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0 ? r : null;
    }
    function layout() {
      const toolbar = visibleRect('.bar'), nav = visibleRect('.mobileNav');
      let top = Math.max(0, toolbar?.bottom || 0) + 4, bottom = root.innerHeight - (nav ? root.innerHeight - nav.top : 0) - 4;
      if (!nav) for (const selector of ['.footer-primary', '.footer-secondary', '#timeBar', '.dockrow']) {
        const r = visibleRect(selector); if (r && r.top > root.innerHeight * .55) bottom = Math.min(bottom, r.top - 8);
      }
      let right = root.innerWidth; const info = visibleRect('#info');
      if (info) {
        if (!nav && info.left > root.innerWidth * .5) right = Math.min(right, info.left - 6);
        if (nav && info.top > root.innerHeight * .45) bottom = Math.min(bottom, info.top - 4);
      }
      section.style.top = Math.round(top) + 'px'; section.style.left = '0px'; section.style.width = Math.max(100, right) + 'px';
      section.style.height = Math.max(100, bottom - top) + 'px';
      const r = section.getBoundingClientRect(), cr = canvas.getBoundingClientRect();
      width = Math.max(1, cr.width); height = Math.max(1, cr.height);
      section.style.setProperty('--eu-physical-controls-bottom', Math.ceil(bar.getBoundingClientRect().bottom - r.top) + 'px');
      const dpr = clamp(root.devicePixelRatio || 1, 1, 3), w = Math.round(width * dpr), h = Math.round(height * dpr);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (scene) camera = boundCamera(camera, limits(scene.radiusLy, width, height), width, height);
    }
    function sync() {
      const next = options.getCatalog(), nextAdapter = options.getAdapter();
      if (scene && next === catalog && nextAdapter === adapter) return false;
      catalog = next; adapter = nextAdapter; setSelected(null); follow = null; history = []; lastFocus = null;
      previousGridStepKm = null; gridTransition = null; previousRulerUnit = null; rulerTransition = null;
      inspector.hidden = true; lastHud = -Infinity;
      try { scene = next && nextAdapter ? createScene(next, nextAdapter, options.getTicks()) : null; latestError = ''; }
      catch (error) { scene = null; latestError = error.message; }
      refreshResults(); return true;
    }
    function reset(keepHistory = false) {
      if (!opened) sync();
      if (!scene) return false;
      camera = { origin: zero(), offset: zero(), x: 0, y: 0, z: 1 };
      const z = Math.min(width, height) * .42 / scene.radiusLy;
      camera.z = clamp(z, limits(scene.radiusLy, width, height).minZoom, limits(scene.radiusLy, width, height).maxZoom);
      follow = null; setSelected(null); lastFocus = null; if (!keepHistory) history = []; inspector.hidden = true;
      texts(); request(); return true;
    }
    function remember() {
      history.push({ camera: { ...camera, origin: [...camera.origin], offset: [...camera.offset] }, selected: selected?.key, follow });
      if (history.length > 40) history.shift();
    }
    function focus(value, rememberView = true, fitCompactGroup = false) {
      if (!opened) { open(value); return !!selected; }
      sync(); const entry = scene?.find(value), ticks = options.getTicks(), p = entry && scene.parts(entry, ticks);
      if (!p) return false;
      if (rememberView) remember();
      const physicalRadius = radiusKm(entry), group = scene.groups.get(entry.system);
      const compactGroup = compactEntry(entry) && (fitCompactGroup || entry.role === 'compact_host' && !entry.profile);
      const extent = compactGroup ? Math.max(scene.compactExtent(entry, ticks), 1 / KM_PER_LY)
        : role(entry) === 'system' ? Math.max(group?.extent || 0, 1 / KM_PER_LY)
        : physicalRadius ? physicalRadius / KM_PER_LY : Math.max(group?.extent || 0, 1 / KM_PER_LY);
      const z = Math.min(width, Math.max(60, height - 200)) * (compactGroup || role(entry) === 'system' ? .36 : .21) / extent;
      camera = { origin: [...p.center], offset: [...p.local], x: 0, y: 0, z };
      camera = boundCamera(camera, limits(scene.radiusLy, width, height), width, height);
      setSelected(entry); follow = entry.key; lastFocus = entry.key;
      inspector.hidden = false; browser.hidden = true; lastHud = -Infinity; texts(); request(); return true;
    }
    function back() {
      const prior = history.pop(); if (!prior) return false;
      camera = prior.camera; setSelected(scene?.find(prior.selected)); follow = prior.follow; inspector.hidden = !selected;
      texts(); lastHud = -Infinity; request(); return true;
    }
    function localPointer(e) { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
    function zoomBy(factor, at = { x: width / 2, y: height / 2 }) {
      if (!scene) return;
      follow = null; camera = zoomAt(camera, width, height, at.x, at.y, factor, limits(scene.radiusLy, width, height));
      camera = boundCamera(camera, limits(scene.radiusLy, width, height), width, height); request();
    }
    function nearestViewportPoint(clientX, clientY, time = options.getTicks()) {
      if (!opened || !scene || !Number.isFinite(clientX) || !Number.isFinite(clientY)) return null;
      const rect = canvas.getBoundingClientRect(), px = clientX - rect.left, py = clientY - rect.top;
      if (px < 0 || py < 0 || px > width || py > height) return null;
      const point = { center: camera.origin, local: [camera.offset[0] + camera.x + (px - width / 2) / camera.z,
        camera.offset[1], camera.offset[2] + camera.y + (py - height / 2) / camera.z] };
      let best = null;
      for (const entry of scene.db.entries) {
        if (role(entry) === 'system') continue;
        const position = scene.parts(entry, time); if (!position) continue;
        const distance = Math.hypot(...difference(position, point));
        if (!best || distance < best.distance) best = { entry, distance, distanceUnit: 'ly' };
      }
      return best;
    }
    function pick(x, y, touch) {
      let best = null, score = Infinity;
      for (const row of rows) {
        if (!stellarDisplayAPI().visibleAt(row,x,y)) continue;
        const distance = Math.hypot(row.x - x, row.y - y), padding = touch ? 16 : 7;
        if (distance > row.radiusPx + padding) continue;
        const value = row.resolved && distance <= row.radiusPx ? distance / Math.max(1, row.radiusPx)
          : 2 + distance / Math.max(1, padding);
        if (value < score) { best = row.entry; score = value; }
      }
      if (best) { focus(best); options.onSelect?.(best); }
    }
    function refreshResults() {
      if (!scene) { results.replaceChildren(); more.hidden = true; return; }
      const query = search.value.trim().toLocaleLowerCase();
      searchRows = scene.db.entries.filter(e => !query ? role(e) === 'system' || role(e) === 'compact_host' && e.key === e.rootKey :
        (e.search + ' ' + name(e)).toLocaleLowerCase().includes(query));
      results.replaceChildren();
      for (const entry of searchRows.slice(0, searchLimit)) {
        const b = button('object', results); b.dataset.key = entry.key;
        const n = node('strong', '', b); n.textContent = name(entry);
        const sub = node('small', '', b); sub.textContent = role(entry) + (entry.system && role(entry) !== 'system' ? ' · ' + name({ name: entry.system.name }) : '');
        b.onclick = () => { focus(entry); options.onSelect?.(entry); };
      }
      more.hidden = searchRows.length <= searchLimit;
    }
    function color(entry) {
      if (horizon(entry)) return '#65738a';
      if (role(entry) === 'compact_host') return compactViewAPI().appearance(entry).color;
      if (role(entry) === 'attachment' && entry.profile && root.EUCompactMap?.appearance) {
        return root.EUCompactMap.appearance(entry.profile).color;
      }
      if (['star', 'companion'].includes(role(entry)))
        return root.EUStellarCompactAppearance?.appearance(entry.star)?.tint || adapter?.star?.(entry.star)?.color || '#fff3bf';
      return entry.category === 'gas_giant' ? '#d8b48d' : entry.category === 'habitable' ? '#8dbab7' : '#a0b1c5';
    }
    function renderBody(row, animationMilliseconds) {
      const { entry, x, y, radiusPx: r, resolved } = row;
      if (horizon(entry) && resolved) {
        // Black-hole horizon: the indexed Schwarzschild radius is a dark silhouette, not a luminous body.
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = '#010208'; ctx.fill();
        ctx.strokeStyle = '#57647a'; ctx.lineWidth = Math.max(.6, Math.min(1.2, r * .015)); ctx.stroke();
        return;
      }
      const compactType = entry.profile?.kind || entry.star;
      const compactAppearance = root.EUStellarCompactAppearance;
      if (resolved && r < 3000 && ['compact_host','attachment','star','companion'].includes(role(entry))
          && compactAppearance?.type(compactType)) {
        if (compactAppearance.draw(ctx,
            {type:compactType,x,y,r,rawTicks:compactAppearance.animationTicks(animationMilliseconds),phaseKey:compactType,physical:true})) return;
        // Loading placeholder stays at the exact physical radius and cannot select an unrelated texture tier.
        ctx.save();
        try { ctx.fillStyle=compactAppearance.appearance(compactType).tint;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill(); }
        finally { ctx.restore(); }
        return;
      }
      if (role(entry) === 'compact_host' && entry.profile && resolved) {
        const appearance = compactViewAPI().appearance(entry);
        ctx.fillStyle = appearance.color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
        // Pulsar annotation is distinct from a neutral neutron-star disk; never use a magnetar asset.
        if (appearance.pulse) {
          const rawTicks=compactAppearance?.animationTicks(animationMilliseconds)??0;
          const wave=stellarDisplayAPI().waveProfile(r,rawTicks);
          const phase=compactAppearance?.pulsePhase(compactType,rawTicks,compactType)??wave.cycle;
          const opacity=wave.alpha*.35*phase*(1-phase)**2;
          ctx.save();ctx.globalAlpha*=opacity;ctx.strokeStyle=appearance.color;ctx.lineWidth=.8;
          if(opacity>0){ctx.beginPath();ctx.arc(x,y,r*(2.2+1.8*phase),0,Math.PI*2);ctx.stroke();}ctx.restore();
        }
        return;
      }
      // Let the host reuse authoritative source-alpha sprites without imposing a second circular mask.
      if (resolved && r < 3000 && options.drawBody?.(ctx, entry, x, y, r) === true) return;
      ctx.strokeStyle = ctx.fillStyle = color(entry); ctx.lineWidth = .8;
      if (!resolved) {
        const arm = selected === entry ? 5 : 2.5;
        ctx.beginPath(); ctx.moveTo(x - arm, y); ctx.lineTo(x + arm, y); ctx.moveTo(x, y - arm); ctx.lineTo(x, y + arm); ctx.stroke();
        return;
      }
      ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
      // An exact physical disk bounds every optional surface renderer; no corona/ring changes its size.
      ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
      const stellar = ['star', 'companion'].includes(role(entry));
      let rendered = false;
      if (stellar && r < 3000 && root.EUStarTextures) rendered = root.EUStarTextures.draw(ctx,
        { type: entry.star, x, y, r, diameterSun: row.radiusKm / 695700 });
      if (!stellar && ['planet', 'compact_planet', 'compact_moon'].includes(role(entry)) && entry.category !== 'gas_giant' && r >= 4 && r < 3000
          && root.EUPlanetMaterials && root.EUTextureBakes) {
        root.EUPlanetMaterials.draw(ctx, x, y, r, entry.materialBody || entry.planet, undefined, width, height); rendered = true;
      }
      if (!rendered && role(entry) !== 'attachment' && !stellar && r > 4) {
        const shade = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
        shade.addColorStop(0, '#ffffff25'); shade.addColorStop(.5, '#00000000'); shade.addColorStop(1, '#000000b0');
        ctx.fillStyle = shade; ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
      }
      ctx.restore();
    }
    function rowsForFrame(time) {
      const out = [], margin = 32, half = Math.hypot(width, height) / 2;
      const include = entry => {
        const p = scene.parts(entry, time); if (!p) return;
        const s = project(p, camera, width, height), rKm = radiusKm(entry), radiusPx = (rKm || 0) / KM_PER_LY * camera.z;
        if (![s.x, s.y, radiusPx].every(Number.isFinite) || s.x + radiusPx < -margin || s.y + radiusPx < -margin
            || s.x - radiusPx > width + margin || s.y - radiusPx > height + margin) return;
        out.push({ entry, point: p, x: s.x, y: s.y, radiusKm: rKm, radiusPx,
          resolved: rKm != null && radiusPx >= 1, marker: radiusPx < 1 || rKm == null });
      };
      for (const group of scene.groups.values()) {
        const c = project({ center: group.center, local: zero() }, camera, width, height), extentPx = group.extent * camera.z;
        if (Math.hypot(c.x - width / 2, c.y - height / 2) > half + extentPx + margin) continue;
        if (extentPx < 5 && selected?.system !== group.entry.system) include(group.entry);
        else for (const entry of group.entries) if (!['system', 'hole', 'attachment'].includes(role(entry))) include(entry);
      }
      // Holes and split-coordinate attachments can be independent of stellar system groups.
      for (const entry of scene.db.entries) if (['hole', 'attachment'].includes(role(entry)) || compactEntry(entry)) include(entry);
      // In XZ projection Y depth orders overlapping disks, without altering their radii.
      const display=stellarDisplayAPI(),stars=out.filter(row=>['star','companion'].includes(role(row.entry))).map(row=>({
        ...row,r:row.resolved?row.radiusPx:0.5,system:row.entry.system,componentId:row.entry.componentId||(role(row.entry)==='star'?'A':'B'),
        depth:-row.point.local[1],opaque:row.resolved,ref:row.entry}));
      const visibility=new Map(display.arrange(stars).map(row=>[row.entry,row]));
      return out.map(row=>visibility.get(row.entry)||row).filter(row=>!row.hidden)
        .sort((a,b)=>(b.point.center[1]-a.point.center[1])+(b.point.local[1]-a.point.local[1])
          || Number(role(a.entry)==='star')-Number(role(b.entry)==='star'));
    }
    function renderLabels() {
      const boxes = [], budget = width < 600 ? 14 : 50;
      const ordered = rows.slice().sort((a, b) => Number(b.entry === selected) - Number(a.entry === selected)
        || Number(role(b.entry) === 'system') - Number(role(a.entry) === 'system') || b.radiusPx - a.radiusPx);
      ctx.font = '11px system-ui, sans-serif'; ctx.textBaseline = 'middle';
      for (const row of ordered) {
        if (boxes.length >= budget && row.entry !== selected) break;
        const text = name(row.entry), r = row.resolved ? Math.min(row.radiusPx, width) : 4;
        const x = row.x + r + 6, y = row.y, w = Math.min(220, ctx.measureText(text).width + 8), h = 16;
        if (x < 0 || y < 76 || x + w > width - 55 || y + h > height - 110) continue;
        if (row.entry !== selected && boxes.some(b => x < b.x + b.w && x + w > b.x && y - h / 2 < b.y + b.h && y + h / 2 > b.y)) continue;
        boxes.push({ x, y: y - h / 2, w, h });
        ctx.fillStyle = '#050b15db'; ctx.fillRect(x - 3, y - h / 2, w, h);
        ctx.fillStyle = row.entry === selected ? '#f3d990' : '#bccfe2'; ctx.fillText(text, x, y, 215);
      }
    }
    const VISUAL_FADE_MS = 180;
    function visualTransitions(now, gr) {
      if (previousGridStepKm == null) previousGridStepKm = gr.stepKm;
      else if (gr.stepKm !== previousGridStepKm) {
        gridTransition = { from: previousGridStepKm, to: gr.stepKm, started: now };
        previousGridStepKm = gr.stepKm;
      }
      let gridProgress = gridTransition ? clamp((now - gridTransition.started) / VISUAL_FADE_MS, 0, 1) : 1;
      if (gridTransition && gridTransition.to !== gr.stepKm) {
        gridTransition = { from: previousGridStepKm, to: gr.stepKm, started: now };
        previousGridStepKm = gr.stepKm; gridProgress = 0;
      }
      const gridLayersNow = gridTransition
        ? gridLayers(camera, width, height, gridTransition.from, gridTransition.to, gridProgress)
        : [{ ...gr, alpha: 1 }];
      const gridFromStepKm = gridTransition?.from;
      if (gridTransition && gridProgress >= 1) gridTransition = null;

      const rulerUnit = unitFor(gr.rulerKm).key;
      if (previousRulerUnit == null) previousRulerUnit = rulerUnit;
      else if (rulerUnit !== previousRulerUnit) {
        rulerTransition = { from: previousRulerUnit, to: rulerUnit, started: now };
        previousRulerUnit = rulerUnit;
      }
      let rulerProgress = rulerTransition ? clamp((now - rulerTransition.started) / VISUAL_FADE_MS, 0, 1) : 1;
      if (rulerTransition && rulerTransition.to !== rulerUnit) {
        rulerTransition = { from: previousRulerUnit, to: rulerUnit, started: now };
        previousRulerUnit = rulerUnit; rulerProgress = 0;
      }
      const rulerFromUnit = rulerTransition?.from;
      if (rulerTransition && rulerProgress >= 1) rulerTransition = null;
      return { gridLayers: gridLayersNow, gridProgress, gridFromStepKm, rulerProgress, rulerFromUnit,
        animateHud: !!gridFromStepKm || !!rulerFromUnit };
    }
    function paintHud(time, gr, transitions) {
      scaleText.textContent = label('100 px: ', '100 px: ') + formatDistance(gr.rulerKm, ru());
      const rulerCrossfade = transitions.rulerFromUnit && transitions.rulerProgress < 1;
      scaleOldText.textContent = rulerCrossfade ? label('100 px: ', '100 px: ')
        + formatDistanceAs(gr.rulerKm, transitions.rulerFromUnit, ru()) : '';
      scaleOldText.style.opacity = rulerCrossfade ? String(1 - transitions.rulerProgress) : '0';
      scaleText.style.opacity = rulerCrossfade ? String(transitions.rulerProgress) : '1';
      cursorText.textContent = label('Центр → курсор (XZ): ', 'Center → cursor (XZ): ')
        + (pointer ? formatDistance(Math.hypot(pointer.x - width / 2, pointer.y - height / 2) / camera.z * KM_PER_LY, ru()) : '—');
      const currentStep = showGrid ? label('Шаг: ', 'Grid: ') + formatDistance(gr.stepKm, ru()) : label('Сетка выключена', 'Grid off');
      stepText.textContent = currentStep;
      const gridCrossfade = showGrid && transitions.gridFromStepKm && transitions.gridProgress < 1;
      stepOldText.textContent = gridCrossfade ? label('Шаг: ', 'Grid: ') + formatDistance(transitions.gridFromStepKm, ru()) : '';
      stepOldText.style.opacity = gridCrossfade ? String(1 - transitions.gridProgress) : '0';
      stepText.style.opacity = gridCrossfade ? String(transitions.gridProgress) : '1';
      plus.disabled = scene && camera.z >= limits(scene.radiusLy, width, height).maxZoom;
      minus.disabled = scene && camera.z <= limits(scene.radiusLy, width, height).minZoom;
      if (selected) {
        const r = radiusKm(selected);
        const projectedR = r == null ? 0 : r / KM_PER_LY * camera.z;
        selectedTitle.textContent = name(selected);
        selectedFacts.textContent = role(selected) === 'system' ? label('Центр системы · физические расстояния', 'System center · physical distances')
          : (r == null ? label('Радиус не указан в индексе', 'Indexed radius unavailable')
            : (horizon(selected) ? label('Диаметр горизонта ', 'Horizon diameter ') : label('Диаметр ', 'Diameter '))
              + formatDistance(2 * r, ru()) + ' · ' + (2 * projectedR).toFixed(2) + ' px')
            + (projectedR < 1 ? label(' · маркер', ' · marker') : '');
        const nearest = state.selection?.nearest;
        nearestText.textContent = nearest ? label('Ближайший в 3D: ', 'Nearest in 3D: ') + name(scene.find(nearest.key)) + ' · ' + formatDistance(nearest.distanceKm, ru()) : '';
        parentButton.hidden = !selected.moon; systemButton.hidden = !selected.system && !compactEntry(selected) || role(selected) === 'system';
        fitButton.hidden = role(selected) === 'system'; detailButton.hidden = !(options.onDetails || options.onSelect);
      }
    }
    function draw(now) {
      if (!opened) return;
      if (sync()) reset();
      if (now - lastLayout > 250) { layout(); texts(); lastLayout = now; }
      const time = options.getTicks();
      if (follow && scene) { const p = scene.parts(scene.find(follow), time); if (p) { camera.origin = [...p.center]; camera.offset = [...p.local]; } }
      ctx.fillStyle = '#060d18'; ctx.fillRect(0, 0, width, height);
      const gr = grid(camera, width, height), transitions = visualTransitions(now, gr);
      if (showGrid) for (const layer of transitions.gridLayers) {
        ctx.save(); ctx.globalAlpha *= layer.alpha;
        for (const line of layer.lines) {
          ctx.strokeStyle = line.major ? '#6088a366' : '#6c9bb31e'; ctx.lineWidth = line.major ? 1 : .7; ctx.beginPath();
          if (line.axis === 'x') { ctx.moveTo(line.px, 0); ctx.lineTo(line.px, height); }
          else { ctx.moveTo(0, line.px); ctx.lineTo(width, line.px); } ctx.stroke();
        }
        ctx.restore();
      }
      rows = scene ? rowsForFrame(time) : [];
      for (const row of rows) {
        ctx.save();
        try {
          if(stellarDisplayAPI().clip(ctx,row,width,height))renderBody(row, now);
        } finally { ctx.restore(); }
      }
      renderLabels();
      // Navigation reticle is a screen annotation, drawn with a gap around the actual disk.
      if (selected) {
        const p = scene.parts(selected, time); if (p) {
          const s = project(p, camera, width, height), r = (radiusKm(selected) || 0) / KM_PER_LY * camera.z + 7;
          ctx.strokeStyle = '#e2c97c'; ctx.lineWidth = 1; ctx.beginPath();
          for (let n = 0; n < 4; n++) { const a = n * Math.PI / 2; ctx.moveTo(s.x + Math.cos(a) * r, s.y + Math.sin(a) * r);
            ctx.lineTo(s.x + Math.cos(a) * (r + 5), s.y + Math.sin(a) * (r + 5)); } ctx.stroke();
        }
      }
      const rulerY = Math.max(90, height - 42), rulerX = width - 175;
      ctx.strokeStyle = '#bdd8e5'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(rulerX, rulerY); ctx.lineTo(rulerX + 100, rulerY);
      for (const x of [rulerX, rulerX + 100]) { ctx.moveTo(x, rulerY - 4); ctx.lineTo(x, rulerY + 4); } ctx.stroke();
      const rulerLabel = formatDistance(gr.rulerKm, ru()); ctx.font = '11px system-ui'; ctx.fillStyle = '#bdd8e5';
      if (transitions.rulerFromUnit && transitions.rulerProgress < 1) {
        ctx.save(); ctx.globalAlpha = 1 - transitions.rulerProgress;
        ctx.fillText(formatDistanceAs(gr.rulerKm, transitions.rulerFromUnit, ru()), rulerX, rulerY - 12); ctx.restore();
        ctx.save(); ctx.globalAlpha = transitions.rulerProgress; ctx.fillText(rulerLabel, rulerX, rulerY - 12); ctx.restore();
      } else ctx.fillText(rulerLabel, rulerX, rulerY - 12);
      empty.hidden = !!scene; empty.textContent = latestError || label('Каталог ещё не готов', 'Catalog is not ready');
      let selection = null;
      if (selected) {
        const r = radiusKm(selected), p = scene.parts(selected, time);
        const nearest = now - lastHud <= 160 && state?.selectedKey === selected.key ? state.selection?.nearest : scene.nearest(selected, time);
        selection = { key: selected.key, radiusKm: r, diameterKm: r == null ? null : 2 * r,
          diameterPx: 2 * (r || 0) / KM_PER_LY * camera.z, relativeLy: p && difference(p, cameraPoint(camera)),
          nearest: nearest?.entry ? { key: nearest.entry.key, distanceKm: nearest.distanceKm, surfaceGapKm: nearest.surfaceGapKm } : nearest || null };
      }
      state = { open: opened, projection: 'XZ', ticks: time, catalogSeed: catalog?.worldSeed, catalogIdentity: catalog,
        camera: { ...camera, origin: [...camera.origin], offset: [...camera.offset] }, limits: scene && limits(scene.radiusLy, width, height),
        viewport: { width, height }, grid: { enabled: showGrid, stepKm: gr.stepKm, spacingPx: gr.spacingPx, rulerKm: gr.rulerKm,
          transition: { fromStepKm: transitions.gridFromStepKm, progress: transitions.gridProgress, layers: transitions.gridLayers.map(layer => ({ stepKm: layer.stepKm, alpha: layer.alpha })) },
          rulerTransition: { fromUnit: transitions.rulerFromUnit, progress: transitions.rulerProgress } },
        focusKey: follow, selectedKey: selected?.key || null, selection, entryCount: scene?.db.entries.length || 0,
        objects: rows.map(r => ({ key: r.entry.key, role: role(r.entry), x: r.x, y: r.y,
          radiusKm: r.radiusKm, radiusPx: r.radiusPx, resolved: r.resolved, marker: r.marker })) };
      if (now - lastHud > 160 || transitions.animateHud) { paintHud(time, gr, transitions); lastHud = now; }
    }
    function frame(now) { raf = 0; if (!opened) return; if (!doc.hidden && now - lastDraw >= 32) { draw(now); lastDraw = now; } request(); }
    function request() { if (opened && !raf) raf = root.requestAnimationFrame(frame); }
    function open(entry) {
      const wasOpen = opened; if (!wasOpen) previousFocus = doc.activeElement;
      opened = true; section.hidden = false; doc.body.classList.add('eu-physical-map-open');
      const replaced = sync(); texts(); layout(); if (entry) { if (!focus(entry)) reset(); } else if (!wasOpen || replaced) reset();
      texts(); lastHud = lastLayout = -Infinity; draw(root.performance.now()); request(); canvas.focus({ preventScroll: true }); return true;
    }
    // Состояние сцены используется лишь для отката синхронного адресного перехода.
    function captureNavigationState() {
      return {scene,adapter,catalog,selected,follow,lastFocus,camera,width,height,opened,previousFocus,
        history:history.slice(),rows,state:state&&{...state},searchLimit,searchRows,latestError,
        previousGridStepKm,gridTransition,previousRulerUnit,rulerTransition,
        inspectorHidden:inspector.hidden,browserHidden:browser.hidden,searchValue:search.value,scroll:results.scrollTop};
    }
    function restoreNavigationState(s) {
      if(!s)return false;
      if(raf)root.cancelAnimationFrame(raf);raf=0;
      scene=s.scene;adapter=s.adapter;catalog=s.catalog;selected=s.selected;follow=s.follow;lastFocus=s.lastFocus;
      camera=s.camera;width=s.width;height=s.height;opened=s.opened;previousFocus=s.previousFocus;
      history=s.history;rows=s.rows;state=s.state;searchLimit=s.searchLimit;searchRows=s.searchRows;latestError=s.latestError;
      previousGridStepKm=s.previousGridStepKm;gridTransition=s.gridTransition;previousRulerUnit=s.previousRulerUnit;rulerTransition=s.rulerTransition;
      section.hidden=!opened;doc.body.classList.toggle('eu-physical-map-open',opened);search.value=s.searchValue;
      refreshResults();inspector.hidden=s.inspectorHidden;browser.hidden=s.browserHidden;results.scrollTop=s.scroll;
      lastDraw=lastHud=lastLayout=-Infinity;request();return true;
    }
    function close() {
      if (!opened) return false;
      opened = false; section.hidden = true; doc.body.classList.remove('eu-physical-map-open');
      if (raf) root.cancelAnimationFrame(raf); raf = 0; touch?.cancel();
      previousFocus?.focus?.({ preventScroll: true }); options.onClose?.();
      if (state) state.open = false; return true;
    }
    backButton.onclick = back; galaxyButton.onclick = () => { remember(); reset(true); };
    browseButton.onclick = () => { browser.hidden = !browser.hidden; searchLimit = 80; refreshResults(); if (!browser.hidden) search.focus(); };
    closeButton.onclick = close; gridButton.onclick = () => { showGrid = !showGrid; texts(); request(); };
    plus.onclick = () => zoomBy(2); minus.onclick = () => zoomBy(.5);
    fitButton.onclick = () => selected && focus(selected); systemButton.onclick = () => selected && (compactEntry(selected)
      ? focus(selected.rootKey, true, true) : focus('system:' + selected.si));
    parentButton.onclick = () => selected && focus(compactEntry(selected) ? selected.parentKey : 'planet:' + selected.si + ':' + selected.pi);
    detailButton.onclick = () => selected && (options.onDetails || options.onSelect)?.(selected);
    search.oninput = () => { searchLimit = 80; refreshResults(); }; more.onclick = () => { searchLimit += 80; refreshResults(); };
    canvas.addEventListener('wheel', e => { e.preventDefault(); e.stopPropagation(); zoomBy(Math.exp(clamp(-e.deltaY * .002, -3, 3)), localPointer(e)); }, { passive: false });
    canvas.addEventListener('pointermove', e => { pointer = localPointer(e); }); canvas.addEventListener('pointerleave', () => { pointer = null; });
    const touch = root.EUMapTouch?.attach(canvas, {
      getCamera: () => camera, setCamera: c => { camera = boundCamera({ ...camera, ...c }, limits(scene?.radiusLy, width, height), width, height); request(); },
      minZoom: () => limits(scene?.radiusLy, width, height).minZoom, maxZoom: () => limits(scene?.radiusLy, width, height).maxZoom,
      onGestureStart: () => { follow = null; }, onActivity: active => canvas.classList.toggle('is-dragging', active),
      onTap: (x, y, kind) => {
        if (options.onPointPick?.(x, y) === true) return;
        const r = canvas.getBoundingClientRect(); pick(x - r.left, y - r.top, kind !== 'mouse');
      }
    });
    function keydown(e) {
      if (!opened || !section.contains(e.target) || e.target?.matches?.('input,textarea,select') && e.key !== 'Escape') return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); if (!browser.hidden) { browser.hidden = true; canvas.focus({ preventScroll: true }); } else close(); }
      else if (e.key === 'Backspace' || e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); e.stopImmediatePropagation(); back(); }
      else if (['+', '=', '-', '_'].includes(e.key)) { e.preventDefault(); e.stopImmediatePropagation(); zoomBy(['+', '='].includes(e.key) ? 2 : .5); }
      else if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
        e.preventDefault(); e.stopImmediatePropagation(); follow = null; const step = (e.shiftKey ? 150 : 40) / camera.z;
        camera.x += e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        camera.y += e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        camera = boundCamera(camera, limits(scene?.radiusLy, width, height), width, height); request();
      }
    }
    doc.addEventListener('keydown', keydown, true);
    const resize = () => { touch?.cancel(); if (opened) { layout(); lastHud = -Infinity; request(); } };
    root.addEventListener('resize', resize); const language = () => { if (opened) { texts(); refreshResults(); lastHud = -Infinity; } };
    root.addEventListener('eu-lang', language);
    return { open, close, reset, focus, zoomBy: factor => {
      if (!opened || !scene || !Number.isFinite(factor) || factor <= 0) return false;
      zoomBy(factor); return true;
    }, nearestViewportPoint, captureNavigationState, restoreNavigationState, snapshot: () => state,
      destroy: () => { close(); touch?.destroy(); doc.removeEventListener('keydown', keydown, true);
        root.removeEventListener('resize', resize); root.removeEventListener('eu-lang', language); section.remove(); } };
  }
  return { KM_PER_LY, KM_PER_AU, KM_PER_PC, MAX_PIXELS_PER_KM, radiusKm, difference, project,
    cameraPoint, limits, boundCamera, zoomAt, unitFor, formatDistance, formatDistanceAs, niceStep, gridAtStep, gridLayers, grid, createScene, mount };
});
