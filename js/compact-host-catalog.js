/* Bind the optional compact-host section to one accepted catalog, without generating bodies. */
(function (root, factory) {
  'use strict';
  const api = factory(root.EUCompactHostPlanets || (typeof module !== 'undefined' && module.exports ? require('./compact-host-planets.js') : null),
    root.EUCompactPopulation || (typeof module !== 'undefined' && module.exports ? require('./compact-population.js') : null));
  root.EUCompactHostCatalog = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function (codec, population) {
  'use strict';
  const own = (value, key) => Object.hasOwn(value, key);
  function seed(value) {
    if (typeof value !== 'string' || !/^-?(0|[1-9][0-9]*)$/.test(value)) throw new TypeError('Catalog worldSeed must be a canonical signed64 string');
    const n = BigInt(value);
    if (String(n) !== value || n < -(1n << 63n) || n > (1n << 63n) - 1n) throw new TypeError('Catalog worldSeed outside signed64');
    return value;
  }
  function bindings(catalog) {
    if (!codec || !population || !catalog || !Array.isArray(catalog.systems)) throw new TypeError('Compact-host catalog dependencies unavailable');
    const worldSeed = seed(catalog.worldSeed), occupied = new Set(), systemIds = new Set(), externalHosts = [];
    for (const system of catalog.systems) {
      if (typeof system.id !== 'string' || systemIds.has(system.id)) throw new TypeError('Missing or duplicate system identity');
      systemIds.add(system.id);
      for (const p of system.planets || []) {
        if (typeof p.id !== 'string' || occupied.has(p.id)) throw new TypeError('Missing or duplicate planet dimension');
        occupied.add(p.id);
        if (!Number.isInteger(p.moons) || p.moons < 0 || p.moons > 32) throw new TypeError('Invalid base moon count');
        for (let i = 0; i < p.moons; i++) {
          const id = p.id + '_moon_' + i;
          if (occupied.has(id)) throw new TypeError('Duplicate base moon dimension');
          occupied.add(id);
        }
      }
    }
    if (own(catalog, 'compactPopulation')) {
      const section = catalog.compactPopulation;
      if (!section || section.version !== population.VERSION || !Array.isArray(section.attachments)) throw new TypeError('Invalid bound compact population');
      const identities = new Set();
      for (const raw of section.attachments) {
        const a = population.fromJson(raw);
        if (a.worldSeed !== worldSeed || identities.has(a.id)) throw new TypeError('Duplicate or mismatched compact attachment');
        identities.add(a.id);
        const system = catalog.systems.find(s => s.id === a.hostSystemId);
        const knownHost = a.role === population.BH_HOST_STAR
          ? a.hostComponentId === 'BH' && (catalog.blackHoles || []).some(h => h.id === a.hostSystemId)
          : system?.stellarHierarchy?.components?.some(c => c.id === a.hostComponentId);
        if (!knownHost) throw new TypeError('Unknown compact attachment host');
        if (!['neutron_star', 'pulsar'].includes(a.profile.kind)) continue;
        externalHosts.push(Object.freeze({ref:Object.freeze({type:'attachment',attachmentId:a.id}), profile:Object.freeze({
          kind:a.profile.kind, massSolar:a.profile.massSolar, radiusKm:a.profile.radiusKm,
          tempK:a.profile.tempK, magneticGauss:a.profile.magneticGauss, luminositySolar:null
        })}));
      }
    }
    // StellarHierarchy has no magnetic-field field: its mass/light/radius data cannot
    // establish the complete profile required for an external component binding.
    return Object.freeze({worldSeed, externalHosts:Object.freeze(externalHosts), occupiedDimensionIds:Object.freeze([...occupied])});
  }
  function read(catalog) {
    if (!catalog || typeof catalog !== 'object' || Array.isArray(catalog)) throw new TypeError('Expected catalog object');
    if (!own(catalog, 'compactHostPlanets')) return undefined;
    return codec.createSection(catalog.compactHostPlanets, bindings(catalog));
  }
  return Object.freeze({bindings, read});
});
