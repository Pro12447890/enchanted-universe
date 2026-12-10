/* Supplementary v1 synthesis for a completed fresh V4 catalog, mirrored in CompactCatalogPolicy.java. */
(function(root) {
  'use strict';
  const VERSION = 'compact-population-v1';
  const STARS = ['red_dwarf', 'orange_dwarf', 'yellow_dwarf', 'white_yellow_dwarf', 'white_star', 'white_blue_dwarf', 'blue_dwarf'];
  // Resolve only at use: no generator import, no window shims, no dependency on script evaluation order.
  function dependency(global, file) {
    if (root[global]) return root[global];
    if (typeof module !== 'undefined' && module.exports) return require(file);
    throw new Error('Fresh V4 compact population requires ' + global);
  }
  function blackHoleStarClass(seed, holeId, ordinal) {
    const P = dependency('EUCompactPopulation', './compact-population.js');
    return STARS[Math.floor(P.unit(seed, holeId, 'BH', 'bh-star-class:' + ordinal) * STARS.length)];
  }
  function generate(catalog) {
    if (catalog.imported || catalog.generationModel !== 'ClassicClimateV4') return [];
    const P = dependency('EUCompactPopulation', './compact-population.js');
    const H = dependency('EUHierarchy', './stellar-hierarchy.js');
    const O = dependency('EUOrbits', './orbits.js');
    const seed = catalog.worldSeed, out = [];
    for (const system of catalog.systems) {
      if (!/^enchanted_universe:system_[0-9]+$/.test(system.id)) continue;
      const h = system.stellarHierarchy;
      for (const c of h.components) {
        const {kind} = P.decide(seed, system.id, c.id);
        if (!kind) continue;
        const zone = H.zones(h).find(z => z.hostId === c.id); // includes every ancestor
        if (!zone) continue;
        const parent = h.orbits.find(n => n.left === c.id || n.right === c.id);
        let hill = null;
        if (parent) {
          const sibling = parent.left === c.id ? parent.right : parent.left;
          const clearance = parent.semiMajorAu * (1 - parent.eccentricity) - H.radius(h, sibling);
          hill = clearance * Math.cbrt(c.mass / (3 * (c.mass + H.mass(h, sibling))));
          if (hill <= 0) continue;
        }
        let peri = null;
        for (const p of system.planets) if (p.orbitHost === c.id) {
          const q = p.orbitData.semiMajorAxisAu * (1 - p.orbitData.eccentricity);
          peri = peri === null ? q : Math.min(peri, q);
        }
        // Synthesis priors only: compact apo <= 1 AU; microBH mass 1e-6 solar, no gas added.
        const envelope = P.CompanionEnvelope(0, Math.min(1, zone.maxAu), peri, hill);
        const host = P.Profile(P.Kind.STAR, c.mass, c.radiusAu * P.AU_KM, c.temperatureK, 0);
        const a = P.placeCompact(seed, system.id, c.id, host, P.compactProfile(kind, null, 1e-6), envelope);
        if (a) out.push(a);
      }
    }
    for (const hole of O.blackHoles(catalog)) {
      if (!/^black_hole_[0-9]+$/.test(hole.id)) continue; // authored lore anchors are never populated
      const count = P.blackHoleStarCount(seed, hole.id, 'BH');
      if (!count) continue;
      const stars = Array.from({length:count}, (_, i) => {
        const c = H.profile(blackHoleStarClass(seed, hole.id, i));
        return P.Profile(P.Kind.STAR, c.mass, c.radiusAu * P.AU_KM, c.temperatureK, 0);
      });
      // Same immutable mass key as BlackHolePhysics.forId / EUBlackHole.profile. The browser
      // display module reads window; derive only its mass here with the existing orbit hash in Node too.
      const mass = hole.massSolar ?? 10 ** (4.5 + 4.5 * O.unit(seed + ':' + hole.id + ':mass'));
      // 100 AU peri, 1 ly apo and 20 AU radial gap are synthesis priors, not observed BH bounds.
      const plan = P.planBlackHoleStars(seed, hole.id, 'BH', P.blackHoleProfile(mass), stars, P.BlackHoleEnvelope(100, 63241, 20));
      out.push(...plan.attachments);
    }
    return out; // plain attachment records already validated by CompactPopulation.fromJson
  }
  const api = Object.freeze({VERSION, generate, blackHoleStarClass});
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.EUCompactCatalogPolicy = api;
})(globalThis);
