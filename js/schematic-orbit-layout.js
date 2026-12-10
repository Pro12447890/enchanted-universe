/* Optional diagram spacing for the ordinary map. AU/LY data and EUOrbits stay untouched.
 * One host-relative, invertible radial map is shared by bodies, tracks and distance charts. */
(function (root, factory) {
  const api = factory();
  if (root) root.EUSchematicOrbitLayout = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const TARGET_INNER_FRACTION = .12, MAX_STRENGTH = 4096;
  const modern = new Set(['ClassicClimateV2', 'ClassicClimateV3', 'ClassicClimateV4']);
  const validPoint = p => p && Number.isFinite(p.x) && Number.isFinite(p.y);
  const validWarp = w => w && Number.isFinite(w.radius) && w.radius > 0
    && Number.isFinite(w.strength) && w.strength > 0 && w.strength <= MAX_STRENGTH;

  // Outside the old orbit envelope the map is identity, so camera/culling limits stay valid.
  function radial(radius, warp, inverse = false) {
    if (!validWarp(warp) || !(radius > 0) || radius >= warp.radius) return radius;
    const fraction = radius / warp.radius, k = warp.strength, logarithm = Math.log1p(k);
    return warp.radius * (inverse ? Math.expm1(fraction * logarithm) / k : Math.log1p(k * fraction) / logarithm);
  }
  function point(value, warp, inverse = false) {
    if (!validPoint(value) || !validWarp(warp)) return value;
    const radius = Math.hypot(value.x, value.y), mapped = radial(radius, warp, inverse);
    const scale = radius > 0 ? mapped / radius : 1;
    return { ...value, x: value.x * scale, y: value.y * scale };
  }
  function strengthFor(fraction) {
    if (!(fraction > 0 && fraction < TARGET_INNER_FRACTION)) return 0;
    const result = k => Math.log1p(k * fraction) / Math.log1p(k);
    if (result(MAX_STRENGTH) <= TARGET_INNER_FRACTION) return MAX_STRENGTH;
    let lo = 0, hi = MAX_STRENGTH;
    for (let n = 0; n < 48; n++) {
      const mid = (lo + hi) / 2;
      if (result(mid) < TARGET_INNER_FRACTION) lo = mid; else hi = mid;
    }
    return hi;
  }
  function eligibility(system) {
    if (!system || !modern.has(system.generationModel)) return 'legacy-projection';
    if (String(system.id || '').endsWith('system_sol') || system.formalName === 'Sol'
      || /^(?:solar system|солнечная система)$/i.test(system.name || '')) return 'solar';
    const h = system.stellarHierarchy;
    if (system.companion || h && (h.components?.length !== 1 || h.orbits?.length)) return 'multiple-stars';
    if (!Array.isArray(system.planets) || system.planets.length < 2) return 'too-few-orbits';
    const host = h?.components[0]?.id || 'A';
    if (system.planets.some(p => ![undefined, null, 'primary', 'barycenter', host].includes(p.orbitHost))) return 'multiple-hosts';
    return null;
  }
  // UI-only properties such as _hover never invalidate or leak into this cache.
  function signature(system, mode) {
    const h = system?.stellarHierarchy;
    return [mode, system?.generationModel, system?.id, system?.name, system?.formalName, system?.companion, system?.planets,
      h, h?.root, h?.components, h?.components?.length, h?.orbits, h?.orbits?.length,
      ...(h?.components || []).flatMap(c => [c.id, c.radiusAu]),
      ...(system?.planets || []).flatMap(p => [p, p.orbitHost, p.orbitAu, p.seed, p.name, p.orbitData,
        ...['semiMajorAxisAu', 'eccentricity', 'inclinationDeg', 'ascendingNodeDeg', 'argumentPeriapsisDeg',
          'initialMeanAnomaly', 'epochTicks', 'periodTicks'].map(k => p.orbitData?.[k])])];
  }
  function equalSignature(a, b) { return a.length === b.length && a.every((value, i) => Object.is(value, b[i])); }

  function create(orbits) {
    if (typeof orbits?.localPosition !== 'function' || typeof orbits?.orbitPath !== 'function') throw Error('Orbit display source required');
    const cache = new WeakMap(), g = orbits.mapGeometry;
    let hostLayout = null;
    const hostSignature = s => [...signature(s, false),
      ...(s.stellarHierarchy?.components || []).flatMap(c => [c, c.mass]),
      ...(s.stellarHierarchy?.orbits || []).flatMap(n => [n, n.id, n.left, n.right, n.semiMajorAu,
        n.eccentricity, n.inclinationRad, n.phase, n.ascendingNodeRad, n.argumentPeriapsisRad])];
    const hostKey = (s, id) => id === 'barycenter' ? s.stellarHierarchy?.root : id === 'primary' || !id ? 'A' : id === 'secondary' ? 'B' : id;
    function hostGroups(system) {
      const h = system?.stellarHierarchy;
      if (!['ClassicClimateV3', 'ClassicClimateV4'].includes(system?.generationModel) || !h || h.components.length < 2
          || String(system.id || '').endsWith('system_sol') || system.formalName === 'Sol') return [];
      const valid = new Set([...h.components.map(c => c.id), ...(h.orbits || []).map(n => n.id)]), groups = new Map();
      for (const p of system.planets || []) {
        const id = hostKey(system, p.orbitHost);
        if (!valid.has(id) || !orbits.hierarchyOrbit(system, p)) continue;
        if (!groups.has(id)) groups.set(id, []);
        groups.get(id).push(p);
      }
      return [...groups].filter(([, planets]) => planets.length >= 2).map(([id, planets]) => ({ id, planets }));
    }
    function activeHost(system, planet) {
      if (!hostLayout || hostLayout.system !== system) return null;
      if (!equalSignature(hostLayout.key, hostSignature(system))) { hostLayout = null; return null; }
      return !planet || hostLayout.paths.has(planet) ? hostLayout : null;
    }
    function activateHost(system, id) {
      const group = hostGroups(system).find(g => g.id === hostKey(system, id));
      if (!group) return null;
      let inner = Infinity, outer = 0;
      const sources = new Map();
      for (const p of group.planets) {
        const source = orbits.orbitPath(system, p);
        if (!source || source.length < 6 || source.length % 2) return null;
        let r = 0;
        for (let i = 0; i < source.length; i += 2) {
          if (!Number.isFinite(source[i]) || !Number.isFinite(source[i + 1])) return null;
          r = Math.max(r, Math.hypot(source[i], source[i + 1]));
        }
        if (!(r > 0)) return null;
        inner = Math.min(inner, r); outer = Math.max(outer, r); sources.set(p, source);
      }
      // A display frame only. Disc sizes, host translations and saved AU remain authoritative.
      const radius = .20, gain = radius / outer;
      if (!Number.isFinite(gain) || !(gain > 0)) return null;
      const target = .30, ratio = inner / outer;
      let lo = 0, hi = MAX_STRENGTH;
      if (ratio < target) for (let i = 0; i < 48; i++) {
        const mid = (lo + hi) / 2;
        if (Math.log1p(mid * ratio) / Math.log1p(mid) < target) lo = mid; else hi = mid;
      }
      const state = { system, host: group.id, planets: group.planets, radius, gain,
        strength: ratio < target ? hi : 0, key: hostSignature(system), paths: new Map() };
      for (const [p, raw] of sources) {
        const path = new Float64Array(raw.length);
        for (let i = 0; i < raw.length; i += 2) {
          const q = point({ x: raw[i] * gain, y: raw[i + 1] * gain }, state);
          path[i] = q.x; path[i + 1] = q.y;
        }
        state.paths.set(p, path);
      }
      hostLayout = state;
      return { host: state.host, radius, gain, strength: state.strength, orbitCount: group.planets.length };
    }
    function hostSnapshot(system) {
      const s = activeHost(system);
      return s && { host: s.host, radius: s.radius, gain: s.gain, strength: s.strength, orbitCount: s.planets.length };
    }
    function build(system, key) {
      const state = { key, active: false, reason: eligibility(system), paths: new Map(), radius: 0, strength: 0, innerBefore: 0, innerAfter: 0 };
      if (state.reason) return state;
      let inner = Infinity;
      for (const planet of system.planets) {
        const path = orbits.orbitPath(system, planet);
        if (!path || path.length < 6 || path.length % 2) { state.reason = 'invalid-track'; return state; }
        let radius = 0;
        for (let i = 0; i < path.length; i += 2) {
          if (!Number.isFinite(path[i]) || !Number.isFinite(path[i + 1])) { state.reason = 'invalid-track'; return state; }
          radius = Math.max(radius, Math.hypot(path[i], path[i + 1]));
        }
        if (!(radius > 0)) { state.reason = 'invalid-track'; return state; }
        inner = Math.min(inner, radius); state.radius = Math.max(state.radius, radius);
        state.paths.set(planet, path);
      }
      state.innerBefore = inner;
      state.strength = strengthFor(inner / state.radius);
      state.active = state.strength > 0; state.reason = state.active ? 'expanded-inner-orbits' : 'already-readable';
      state.innerAfter = radial(inner, state);
      if (state.active) for (const [planet, raw] of state.paths) {
        const path = new Float64Array(raw.length);
        for (let i = 0; i < raw.length; i += 2) {
          const p = point({ x: raw[i], y: raw[i + 1] }, state); path[i] = p.x; path[i + 1] = p.y;
        }
        state.paths.set(planet, path);
      }
      return state;
    }
    function layout(system) {
      if (!system || typeof system !== 'object') return { active: false, reason: 'missing-system' };
      const key = signature(system, !!orbits.isRealistic?.()), previous = cache.get(system);
      if (previous && equalSignature(previous.key, key)) return previous;
      const next = build(system, key); cache.set(system, next); return next;
    }
    function localPosition(system, planet, ticks) {
      const raw = orbits.localPosition(system, planet, ticks), host = activeHost(system, planet);
      if (host) return point({ ...raw, x: raw.x * host.gain, y: raw.y * host.gain }, host);
      const state = layout(system);
      return state.active && state.paths.has(planet) ? point(raw, state) : raw;
    }
    function orbitPath(system, planet) {
      const host = activeHost(system, planet);
      if (host) return host.paths.get(planet);
      const state = layout(system);
      return state.active && state.paths.has(planet) ? state.paths.get(planet) : orbits.orbitPath(system, planet);
    }
    function snapshot(system) {
      const s = layout(system);
      return { active: s.active, reason: s.reason, radius: s.radius || 0, strength: s.strength || 0,
        innerBefore: s.innerBefore || 0, innerAfter: s.innerAfter || 0, orbitCount: system?.planets?.length || 0 };
    }
    function measurementFrame(system, frame, planet) {
      const host = activeHost(system, planet);
      if (frame && host) return { ...frame, scale: frame.scale * host.gain,
        orbitLayout: { radius: host.radius, strength: host.strength }, host: host.host };
      const state = layout(system);
      return frame && state.active ? { ...frame, orbitLayout: { radius: state.radius, strength: state.strength } } : frame;
    }
    // Frames remain serializable. Square-grid frames omit orbitLayout and keep their existing geometry.
    function chartPoint(frame, value, inverse) {
      const warp = frame?.orbitLayout;
      if (!validWarp(warp)) return value;
      const p = point({ x: value.x - frame.origin.x, y: value.y - frame.origin.y }, warp, inverse);
      return { x: frame.origin.x + p.x, y: frame.origin.y + p.y };
    }
    const planeToWorld = (frame, value) => chartPoint(frame, g.planeToWorld(frame, value), false);
    const worldToPlane = (frame, value) => g.worldToPlane(frame, chartPoint(frame, value, true));
    const geometry = g && { ...g, planeToWorld, worldToPlane,
      chartDistanceKm(frame, a, b) {
        const p = worldToPlane(frame, a), q = worldToPlane(frame, b);
        return Math.hypot(q.x - p.x, q.y - p.y) * frame.unitKm;
      }
    };
    return { localPosition, orbitPath, measurementFrame, geometry, snapshot, hostGroups, activateHost, hostSnapshot,
      hostAffects: (system, planet) => !!activeHost(system, planet), clearHost: () => { hostLayout = null; },
      invalidate: system => { cache.delete(system); if (hostLayout?.system === system) hostLayout = null; } };
  }
  return { create, radial, point, strengthFor, TARGET_INNER_FRACTION, MAX_STRENGTH };
});
