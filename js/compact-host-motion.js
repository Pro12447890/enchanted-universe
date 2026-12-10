/* Pure nested-Kepler motion for an already accepted compact-host section. */
(function (root, factory) {
  const codec = root && root.EUCompactHostPlanets
    ? root.EUCompactHostPlanets
    : (typeof module !== 'undefined' && module.exports ? require('./compact-host-planets.js') : null);
  const api = factory(codec);
  if (root) root.EUCompactHostMotion = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (C) {
  'use strict';
  if (!C || C.SCHEMA !== 'eu.compact-host-planets.v1') throw new Error('Load compact-host-planets before compact-host-motion');
  const KM_PER_LY = 9460730472580.8, TAU = 2 * Math.PI;
  const MODES = new Set(['CONDITIONAL', 'REALISTIC']);
  const POSITION = ['anchorXLy', 'anchorYLy', 'anchorZLy', 'offsetXKm', 'offsetYKm', 'offsetZKm'];
  const PROFILE = ['kind', 'massSolar', 'radiusKm', 'tempK', 'magneticGauss', 'luminositySolar'];
  function finite(...v) { if (!v.every(x => typeof x === 'number' && Number.isFinite(x))) throw new RangeError('Nonfinite motion result/input'); }
  function freeze(o) { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.values(o).forEach(freeze); Object.freeze(o); } return o; }
  function vec(x, y, z) { finite(x, y, z); return Object.freeze({ x, y, z }); }
  function scale(v, k) { return vec(v.x * k, v.y * k, v.z * k); }
  function position(p) { if (!p) throw new RangeError('Missing split position'); finite(...POSITION.map(k => p[k])); return Object.fromEntries(POSITION.map(k => [k, p[k]])); }
  function addKm(p, d) { const out = position(p); out.offsetXKm += d.x; out.offsetYKm += d.y; out.offsetZKm += d.z; finite(out.offsetXKm, out.offsetYKm, out.offsetZKm); return Object.freeze(out); }
  function relativeKm(p, origin) {
    return vec((p.anchorXLy - origin.anchorXLy) * KM_PER_LY + (p.offsetXKm - origin.offsetXKm),
      (p.anchorYLy - origin.anchorYLy) * KM_PER_LY + (p.offsetYKm - origin.offsetYKm),
      (p.anchorZLy - origin.anchorZLy) * KM_PER_LY + (p.offsetZKm - origin.offsetZKm));
  }
  function eMinusSin(x) {
    if (Math.abs(x) >= .1) return x - Math.sin(x);
    const s = x * x;
    return x * s * (1 / 6 + s * (-1 / 120 + s * (1 / 5040 + s * (-1 / 362880 + s / 39916800))));
  }
  function eccentricAnomaly(mean, e) {
    finite(mean, e); if (e < 0 || e >= 1) throw new RangeError('Elliptic anomaly domain');
    let m = mean % TAU; if (m < 0) m += TAU;
    const reflect = m > Math.PI; if (reflect) m = TAU - m;
    if (m === 0 || e === 0) return reflect ? TAU - m : m;
    let lo = 0, hi = Math.PI, value = e < .8 ? m : Math.PI;
    for (let i = 0; i < 96; i++) {
      const f = (1 - e) * value + e * eMinusSin(value) - m;
      if (Math.abs(f) <= 8e-15 * m) return reflect ? TAU - value : value;
      if (f > 0) hi = value; else lo = value;
      const s = Math.sin(value * .5), derivative = (1 - e) + 2 * e * s * s;
      let next = value - f / derivative;
      if (!(next > lo && next < hi)) next = lo + (hi - lo) * .5;
      value = next;
    }
    throw new RangeError('Kepler iteration did not converge within budget');
  }
  function orbital(o, ticks, mode) {
    if (!o || !MODES.has(mode)) throw new TypeError('Elements and explicit mode required');
    finite(ticks);
    const period = mode === 'REALISTIC' ? o.realPeriodTicks : o.periodTicks;
    if (!(period > 0 && Number.isFinite(period))) throw new RangeError('Invalid selected period');
    let turns = o.initialMeanAnomaly / TAU + (ticks % period) / period - (o.epochTicks % period) / period;
    turns -= Math.floor(turns);
    const mean = turns * TAU, eccentric = eccentricAnomaly(mean, o.eccentricity), half = Math.sin(eccentric * .5);
    const x = o.semiMajorAxisAu * ((1 - o.eccentricity) - 2 * half * half);
    const z = o.semiMajorAxisAu * Math.sqrt((1 - o.eccentricity) * (1 + o.eccentricity)) * Math.sin(eccentric);
    const arg = o.argumentPeriapsisDeg * (Math.PI / 180), inc = o.inclinationDeg * (Math.PI / 180), node = o.ascendingNodeDeg * (Math.PI / 180);
    const x1 = x * Math.cos(arg) - z * Math.sin(arg), z1 = x * Math.sin(arg) + z * Math.cos(arg);
    const z2 = z1 * Math.cos(inc), y = z1 * Math.sin(inc);
    return Object.freeze({ periodTicks: period, meanAnomaly: mean, eccentricAnomaly: eccentric,
      relativeAu: vec(x1 * Math.cos(node) - z2 * Math.sin(node), y, x1 * Math.sin(node) + z2 * Math.cos(node)) });
  }
  function refKey(r) { return JSON.stringify([r.type, r.systemId ?? null, r.componentId ?? null, r.attachmentId ?? null]); }
  function sameProfile(a, b) { return !!b && PROFILE.every(k => a[k] === b[k]); }
  function failed(status, detail, missingHostIds = []) { return freeze({ status, snapshot: null, missingHostIds, detail }); }
  function resolve(section, ticks, mode, live = null) {
    if (!section || section.schema !== C.SCHEMA || !Array.isArray(section.hosts) || !Array.isArray(section.planets)
        || !Number.isFinite(ticks) || !MODES.has(mode)) return failed('INVALID_INPUT', 'Accepted section, finite time and explicit mode required');
    const external = section.hosts.filter(h => ['component', 'attachment'].includes(h.ref.type)), current = new Map();
    if (external.length) {
      if (live === null) return failed('UNKNOWN_EXTERNAL', 'Live host states required', external.map(h => h.id));
      if (live.worldSeed !== section.worldSeed || live.ticks !== ticks || live.mode !== mode || !Array.isArray(live.hosts) || live.hosts.length > C.MAX_HOSTS * 4)
        return failed('INVALID_EXTERNAL', 'Live seed/time/mode differs from requested snapshot');
      try {
        for (const state of live.hosts) {
          if (!state || !state.ref || !['component', 'attachment'].includes(state.ref.type)) return failed('INVALID_EXTERNAL', 'External ref kind');
          const key = refKey(state.ref); if (current.has(key)) return failed('INVALID_EXTERNAL', 'Duplicate live host ref');
          position(state.position); current.set(key, state);
        }
      } catch (error) { return failed('INVALID_EXTERNAL', error.message); }
      const missing = [];
      for (const h of external) {
        const state = current.get(refKey(h.ref));
        if (!state) missing.push(h.id);
        else if (!sameProfile(h.profile, state.profile)) return failed('INVALID_EXTERNAL', 'Live profile differs from accepted host');
      }
      if (missing.length) return failed('UNKNOWN_EXTERNAL', 'Missing live hosts; no partial snapshot', missing);
    }
    try {
      const index = new Map(section.hosts.map(h => [h.id, h])), parents = new Map(), masses = new Map();
      for (const h of section.hosts) if (h.ref.type === 'barycentre') {
        parents.set(h.ref.leftHostId, h.id); parents.set(h.ref.rightHostId, h.id);
      }
      function mass(h) {
        if (!h) throw new RangeError('Missing host in accepted graph');
        if (masses.has(h.id)) return masses.get(h.id);
        const v = h.ref.type === 'barycentre' ? mass(index.get(h.ref.leftHostId)) + mass(index.get(h.ref.rightHostId)) : h.profile.massSolar;
        finite(v); masses.set(h.id, v); return v;
      }
      section.hosts.forEach(mass);
      const hosts = Object.create(null), planets = Object.create(null);
      function place(h, origin) {
        if (!h) throw new RangeError('Missing host in accepted graph');
        hosts[h.id] = { position: position(origin), massSolar: masses.get(h.id) };
        if (h.ref.type === 'barycentre') {
          const left = masses.get(h.ref.leftHostId), right = masses.get(h.ref.rightHostId), total = left + right;
          const q = scale(orbital(h.binaryOrbit, ticks, mode).relativeAu, C.KM_PER_AU);
          place(index.get(h.ref.leftHostId), addKm(origin, scale(q, -right / total)));
          place(index.get(h.ref.rightHostId), addKm(origin, scale(q, left / total)));
        }
      }
      for (const h of section.hosts) {
        if (['component', 'attachment'].includes(h.ref.type)) hosts[h.id] = { position: position(current.get(refKey(h.ref)).position), massSolar: masses.get(h.id) };
        else if (!parents.has(h.id)) place(h, h.position);
      }
      for (const p of section.planets) {
        const hostPosition = hosts[p.hostId]; if (!hostPosition) throw new RangeError('Planet host position unavailable');
        const state = orbital(p.body.orbitalElements, ticks, mode), delta = scale(state.relativeAu, C.KM_PER_AU);
        planets[p.body.id] = { hostId: p.hostId, position: addKm(hostPosition.position, delta), relativeKm: delta, periodTicks: state.periodTicks };
      }
      return freeze({ status: 'READY', snapshot: { worldSeed: section.worldSeed, ticks, mode, hosts, planets }, missingHostIds: [], detail: 'Nested Kepler ephemeris only' });
    } catch (error) { return failed('NUMERICAL_FAILURE', error.message); }
  }
  return Object.freeze({ KM_PER_LY, resolve, orbital, eccentricAnomaly, addKm, relativeKm });
});
