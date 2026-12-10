/* Typed views of explicit compact-host records. No generated bodies or ordinary-system aliases. */
(function (root, factory) {
  const api = factory(root,
    root.EUCompactHostPlanets || (typeof module !== 'undefined' && module.exports ? require('./compact-host-planets.js') : null),
    root.EUCompactHostMotion || (typeof module !== 'undefined' && module.exports ? require('./compact-host-motion.js') : null),
    root.EUCompactHostCatalog || (typeof module !== 'undefined' && module.exports ? require('./compact-host-catalog.js') : null));
  root.EUCompactHostView = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root, C, M, Catalog) {
  'use strict';
  const KM_PER_LY = 9460730472580.8, KM_PER_AU = 149597870.7;
  const roles = new Set(['compact_host', 'compact_planet', 'compact_moon']);
  const cache = new WeakMap();
  const freeze = value => {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
      Object.values(value).forEach(freeze); Object.freeze(value);
    }
    return value;
  };
  const isEntry = e => !!e && roles.has(e.role);
  const keyHost = id => 'compact-host:' + id;
  const keyPlanet = id => 'compact-planet:' + id;
  const keyMoon = (id, index) => 'compact-moon:' + id + ':' + index;
  function parentIndex(section) {
    const out = new Map();
    for (const h of section.hosts) if (h.ref.type === 'barycentre') {
      out.set(h.ref.leftHostId, h.id); out.set(h.ref.rightHostId, h.id);
    }
    return out;
  }
  function rootId(section, hostId) {
    if (!section || !section.hosts.some(h => h.id === hostId)) return null;
    const parents = parentIndex(section); let id = hostId;
    for (let i = 0; i <= section.hosts.length; i++) {
      if (!parents.has(id)) return id;
      id = parents.get(id);
    }
    return null;
  }
  function bodyView(body) {
    return freeze({ ...body, gauss: body.magneticGauss, orbitData: body.orbitalElements,
      mystery: body.archetype === 'mystery', customMoons: body.moonSpecs, exportMoonSpecs: body.moonSpecs });
  }
  function moonBody(parent, moon) {
    // Same signed-long seed derivation as the native moonSpec adapter, without an RNG call.
    const seed = BigInt.asIntN(64, BigInt(parent.seed) ^ (0x9e3779b97f4a7c15n * BigInt(moon.index + 1))).toString();
    return freeze({ ...moon, id: parent.id + '_moon_' + moon.index, seed,
      diameterEarth: moon.radiusKm / 6371, moons: 0, rings: false, gauss: 0 });
  }
  function describe(section) {
    const out = [], parents = parentIndex(section), hosts = new Map(section.hosts.map(h => [h.id, h]));
    const mass = id => { const h = hosts.get(id); return h.ref.type === 'barycentre'
      ? mass(h.ref.leftHostId) + mass(h.ref.rightHostId) : h.profile.massSolar; };
    function stars(id) {
      const h = hosts.get(id); return h.ref.type === 'barycentre'
        ? [...stars(h.ref.leftHostId), ...stars(h.ref.rightHostId)] : [h.profile.kind];
    }
    const common = id => ({ compactRootId: rootId(section, id), hostId: id,
      rootKey: keyHost(rootId(section, id)), sm: false });
    for (const h of section.hosts) out.push(freeze({ ...common(h.id), key: keyHost(h.id), id: h.id,
      kind: 'star', role: 'compact_host', name: h.id, componentId: h.id,
      compactRecord: h, profile: h.profile, star: h.profile?.kind || 'barycentre',
      temperatureK: h.profile?.tempK ?? null, luminosity: h.profile?.luminositySolar ?? null,
      mass: mass(h.id), field: h.profile?.magneticGauss ?? null, radiusKm: h.profile?.radiusKm ?? null,
      diameter: h.profile ? h.profile.radiusKm / 6371 : null, biomes: [], gases: [],
      parentKey: parents.has(h.id) ? keyHost(parents.get(h.id)) : null }));
    for (const p of section.planets) {
      const b = bodyView(p.body), hostStars = [...new Set(stars(p.hostId))];
      const base = { ...common(p.hostId), planet: b, compactRecord: p, parentKey: keyHost(p.hostId),
        hostStars, star: hostStars[0], mass: p.massSolar, ...b,
        field: b.magneticGauss, diameter: b.diameterEarth, radiusKm: b.diameterEarth * 6371,
        gases: b.composition.map(s => s.split(':')[0].trim().toUpperCase()),
        land: b.category !== 'gas_giant' && !['forbidden', 'brown_dwarf', 'mystery'].includes(b.archetype) };
      out.push(freeze({ ...base, key: keyPlanet(b.id), kind: 'planet', role: 'compact_planet' }));
      for (const m of b.moonSpecs) out.push(freeze({ ...common(p.hostId), key: keyMoon(b.id, m.index),
        id: b.id + '_moon_' + m.index, name: m.name, kind: 'moon', role: 'compact_moon',
        planet: b, moon: m, materialBody: moonBody(b, m), compactRecord: p,
        parentKey: keyPlanet(b.id), radiusKm: m.radiusKm, diameter: m.radiusKm / 6371,
        category: m.category, archetype: m.archetype, atmosphere: m.atmosphere,
        gravity: m.gravity, radiation: m.radiation, temperatureC: m.temperatureC,
        biomes: m.biomes, composition: m.composition, gases: m.composition.map(s => s.split(':')[0].trim().toUpperCase()),
        rings: false, hostStars, star: hostStars[0], land: m.category !== 'gas_giant' && m.archetype !== 'forbidden' }));
    }
    return Object.freeze(out);
  }
  function data(catalog) {
    if (!catalog || !Object.hasOwn(catalog, C.FIELD)) return null;
    const old = cache.get(catalog);
    if (old && old.source === catalog.compactHostPlanets) return old;
    const section = Catalog.read(catalog); // Explicit null, invalid bindings and collisions reject here.
    const entries = describe(section), value = { source: catalog.compactHostPlanets, section, entries,
      byKey: new Map(entries.map(e => [e.key, e])), last: null };
    cache.set(catalog, value); return value;
  }
  const entries = catalog => data(catalog)?.entries || Object.freeze([]);
  function liveStates(d, catalog, adapter, ticks, realistic, attachments, attachmentParts) {
    const hosts = [];
    for (const h of d.section.hosts) {
      if (h.ref.type !== 'attachment') continue; // Components lack a complete catalog profile; never guess it.
      const found = attachments.filter(e => e.attachment?.id === h.ref.attachmentId);
      if (found.length !== 1 || typeof attachmentParts !== 'function') continue;
      const e = found[0], p = e.profile;
      if (!p || !['neutron_star', 'pulsar'].includes(p.kind)
          || !['kind', 'massSolar', 'radiusKm', 'tempK', 'magneticGauss'].every(k => p[k] === h.profile[k])
          || h.profile.luminositySolar !== null) continue;
      const split = attachmentParts(e, catalog, adapter, ticks, realistic);
      if (!split || ![...split.center, ...split.local].every(Number.isFinite)) continue;
      hosts.push({ ref: h.ref, profile: h.profile, position: {
        anchorXLy: split.center[0], anchorYLy: split.center[1], anchorZLy: split.center[2],
        offsetXKm: split.local[0] * KM_PER_LY, offsetYKm: split.local[1] * KM_PER_LY, offsetZKm: split.local[2] * KM_PER_LY } });
    }
    return { worldSeed: d.section.worldSeed, ticks, mode: realistic ? 'REALISTIC' : 'CONDITIONAL', hosts };
  }
  function snapshot(catalog, adapter, ticks, realistic, attachments = [], attachmentParts = null) {
    const d = data(catalog); if (!d) return null;
    const mode = realistic ? 'REALISTIC' : 'CONDITIONAL';
    const live = liveStates(d, catalog, adapter, ticks, realistic, attachments, attachmentParts);
    const liveStamp = JSON.stringify(live.hosts);
    if (d.last && d.last.ticks === ticks && d.last.mode === mode && d.last.adapter === adapter
        && d.last.liveStamp === liveStamp) return d.last.result;
    const result = M.resolve(d.section, ticks, mode, live);
    d.last = { ticks, mode, adapter, liveStamp, result, parts: new Map() }; return result;
  }
  function moonOffset(parent, moon, ticks, realistic) {
    let period = Number(moon.periodTicks);
    if (realistic) {
      const radius = Math.max(2e5, parent.diameterEarth * 6371 * 1000);
      const mass = Math.max(1e21, Math.max(.05, parent.gravity) * 9.80665 * radius * radius / 6.674e-11);
      const distance = Math.max(1e6, moon.distanceKm * 1000);
      period = Math.max(60, 2 * Math.PI * Math.sqrt(distance ** 3 / (6.674e-11 * mass)) / 86400 * 24000);
    }
    let turns;
    if (!realistic && Number.isSafeInteger(Math.trunc(ticks))) {
      const integer = Math.trunc(ticks), exact = BigInt(integer) % BigInt(moon.periodTicks);
      turns = Number(exact) / period + (ticks - integer) / period + moon.phaseOffset;
    } else turns = (ticks % period) / period + moon.phaseOffset;
    const a = 2 * Math.PI * (turns - Math.floor(turns)), tilt = moon.tiltDeg * Math.PI / 180, yaw = moon.yawDeg * Math.PI / 180;
    const x = Math.cos(a) * moon.distanceKm, y = Math.sin(a) * Math.cos(tilt) * moon.distanceKm, z = Math.sin(a) * Math.sin(tilt) * moon.distanceKm;
    return { x: x * Math.cos(yaw) - z * Math.sin(yaw), y, z: x * Math.sin(yaw) + z * Math.cos(yaw) };
  }
  function parts(entry, catalog, adapter, ticks, realistic, attachments = [], attachmentParts = null) {
    if (!isEntry(entry)) return null;
    const d = data(catalog), current = d?.byKey.get(entry.key);
    if (!current || current.compactRecord !== entry.compactRecord) return null;
    const resolved = snapshot(catalog, adapter, ticks, realistic, attachments, attachmentParts);
    if (resolved?.status !== 'READY') return null;
    if (d.last.parts.has(entry.key)) return d.last.parts.get(entry.key);
    let p = current.role === 'compact_host' ? resolved.snapshot.hosts[current.id]?.position
      : resolved.snapshot.planets[current.planet.id]?.position;
    if (!p) return null;
    if (current.role === 'compact_moon') p = M.addKm(p, moonOffset(current.planet, current.moon, ticks, realistic));
    const value = freeze({ center: [p.anchorXLy, p.anchorYLy, p.anchorZLy],
      local: [p.offsetXKm / KM_PER_LY, p.offsetYKm / KM_PER_LY, p.offsetZKm / KM_PER_LY], splitKm: p });
    d.last.parts.set(entry.key, value); return value;
  }
  // Pure address adapter for a section already accepted by the codec. Runtime callers
  // use location() below, which also checks the current catalog identity/bindings.
  function locationFor(section, entry) {
    if (!section || !isEntry(entry)) return null;
    const e = describe(section).find(e => e.key === entry.key && e.compactRecord === entry.compactRecord);
    if (!e) return null;
    return { seed: section.worldSeed, system: 'compact:' + e.compactRootId, componentId: e.hostId,
      designation: e.role === 'compact_host' ? null : e.planet.designation,
      moonIndex: e.role === 'compact_moon' ? e.moon.index + 1 : null };
  }
  function location(entry, catalog) {
    if (!isEntry(entry)) return null;
    const d = data(catalog), e = d?.byKey.get(entry.key);
    return e && e.compactRecord === entry.compactRecord ? locationFor(d.section, e) : null;
  }
  function extentKm(entry, catalog) {
    const d = data(catalog); if (!d || !isEntry(entry)) return 0;
    const hosts = new Map(d.section.hosts.map(h => [h.id, h])), parents = parentIndex(d.section);
    let id = entry.role === 'compact_host' ? entry.id : entry.hostId, total = 0;
    for (let n = 0; parents.has(id) && n <= hosts.size; n++) {
      id = parents.get(id); const o = hosts.get(id).binaryOrbit; total += o.semiMajorAxisAu * (1 + o.eccentricity) * KM_PER_AU;
    }
    if (entry.role !== 'compact_host') {
      const o = entry.planet.orbitalElements; total += o.semiMajorAxisAu * (1 + o.eccentricity) * KM_PER_AU;
      if (entry.moon) total += entry.moon.distanceKm;
    }
    return total;
  }
  function appearance(entry) {
    const kind = entry.profile?.kind;
    const typed = root.EUStellarCompactAppearance?.appearance(kind);
    if (typed) return { color: typed.tint, pulse: typed.pulsar, barycentre: false };
    return { color: ({ neutron_star: '#bfe0ff', pulsar: '#bfe0ff', white_dwarf: '#ecf4ff', star: '#fff0ca' })[kind] || '#7184a5',
      pulse: kind === 'pulsar', barycentre: entry.role === 'compact_host' && !entry.profile };
  }
  return Object.freeze({ isEntry, entries, describe, rootId, snapshot, parts, location, locationFor, extentKm, appearance, moonOffset });
});
