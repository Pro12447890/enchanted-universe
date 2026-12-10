/* Explicit ordinary-map focus only. Positions, periods, materials and draw order remain authoritative. */
(function (root, factory) {
  const api = factory();
  if (root) root.EUHierarchicalPlanetFocus = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const CLEARANCE = 4, ROUNDING_GUARD = 2, HOVER_ENVELOPE = 1.28, HARD_MAX_ZOOM = 1e8;
  const positive = n => Number.isFinite(n) && n > 0;
  function eligible(system) {
    return !!system && ['ClassicClimateV3', 'ClassicClimateV4'].includes(system.generationModel)
      && !!system.stellarHierarchy && !String(system.id || '').endsWith('system_sol')
      && system.formalName !== 'Sol' && !/^(?:solar system|солнечная система)$/i.test(system.name || '');
  }
  // Website focus has always requested .23 of the shorter CSS viewport dimension.
  // Preserve its diameter law below this cap; do not substitute the Java GUI radius law.
  function radiusCap(width, height) { return .23 * Math.max(1, Math.min(width, height)); }
  function radius(unit, zoom, width, height, hover = 0) {
    return Math.min(radiusCap(width, height), Math.max(1.1, unit * zoom))
      * (1 + .28 * Math.max(0, Math.min(1, Number(hover) || 0)));
  }
  function host(id, hierarchy) {
    return id === 'barycenter' ? hierarchy?.root : id === 'secondary' ? 'B' : !id || id === 'primary' ? 'A' : id;
  }
  function valid(body) {
    return !!body && typeof body.host === 'string' && body.host.length > 0
      && Number.isFinite(body.x) && Number.isFinite(body.y) && positive(body.radiusUnit) && positive(body.footprint);
  }
  function ulp(value) {
    const n = Math.abs(value);
    return n === 0 || n < 2 ** -1022 ? Number.MIN_VALUE : 2 ** (Math.floor(Math.log2(n)) - 52);
  }
  function boundedZoom(value, floor, maximum, fit) {
    const low = positive(floor) ? floor : 1e-6;
    const high = positive(maximum) ? Math.max(low, maximum) : Math.max(low, 60000);
    const n = Number(value), wanted = Number.isNaN(n) ? (positive(fit) ? fit : low) : n;
    return Math.max(low, Math.min(high, wanted));
  }
  function maximumZoom(baseMaximum, localOrbitWorld, footprint, coordinateBound, width, height) {
    const base = positive(baseMaximum) ? baseMaximum : 60000;
    if (!positive(localOrbitWorld) || !positive(footprint) || !positive(coordinateBound)) return Math.min(base, HARD_MAX_ZOOM);
    const ceiling = Math.min(HARD_MAX_ZOOM, .125 / (32 * ulp(Math.max(1, coordinateBound))));
    const frame = 2 * radiusCap(width, height) * HOVER_ENVELOPE * footprint + CLEARANCE + ROUNDING_GUARD;
    return Math.min(ceiling, Math.max(base, frame / localOrbitWorld * 64));
  }
  function hull(body, zoom, width, height) {
    return radius(body.radiusUnit, zoom, width, height, 1) * body.footprint;
  }
  // Same-host local gaps avoid subtracting the much larger stellar translations.
  function plan(bodies, selected, requested, maximum, width, height) {
    const high = positive(maximum) ? maximum : 60000;
    let zoom = boundedZoom(requested, Math.min(1e-6, high), high, 1);
    const target = bodies?.[selected];
    if (!valid(target)) return { zoom, maximumZoom: high, unresolved: 1, limited: false, separated: false };
    let unresolved = 0;
    for (let i = 0; i < bodies.length; i++) {
      const peer = bodies[i]; if (i === selected) continue;
      if (!peer) { unresolved++; continue; }
      if (peer.host !== target.host) continue;
      if (!valid(peer) || !positive(Math.hypot(peer.x - target.x, peer.y - target.y))) unresolved++;
    }
    for (let iteration = 0; iteration < 32; iteration++) {
      let need = zoom;
      for (let i = 0; i < bodies.length; i++) {
        const peer = bodies[i];
        if (i === selected || !valid(peer) || peer.host !== target.host) continue;
        const gap = Math.hypot(peer.x - target.x, peer.y - target.y);
        if (!positive(gap)) continue;
        need = Math.max(need, (hull(target, zoom, width, height) + hull(peer, zoom, width, height) + CLEARANCE + ROUNDING_GUARD) / gap);
      }
      const next = Math.min(high, need);
      if (next <= zoom || need <= zoom * (1 + 1e-14)) break;
      zoom = next;
    }
    let limited = false;
    for (let i = 0; i < bodies.length; i++) {
      const peer = bodies[i]; if (i === selected || !valid(peer) || peer.host !== target.host) continue;
      const gap = Math.hypot(peer.x - target.x, peer.y - target.y);
      if (positive(gap) && gap * zoom + 1e-8 < hull(target, zoom, width, height) + hull(peer, zoom, width, height) + CLEARANCE + ROUNDING_GUARD) limited = true;
    }
    return { zoom, maximumZoom: high, unresolved, limited, separated: unresolved === 0 && !limited };
  }
  return { eligible, radiusCap, radius, host, ulp, boundedZoom, maximumZoom, plan, hull,
    CLEARANCE, ROUNDING_GUARD, HOVER_ENVELOPE, HARD_MAX_ZOOM };
});
