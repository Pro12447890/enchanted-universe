/* Explicit BH metadata only. Missing physical fields are not synthesized from object IDs. */
(function (root) {
  'use strict';
  const RS = 2.95325008;
  function number(value) {
    if (typeof value !== 'number' && typeof value !== 'string' || typeof value === 'string' && !value.trim()) return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  const positive = value => { const n = number(value); return n !== null && n > 0 ? n : null; };
  const nonnegative = value => { const n = number(value); return n !== null && n >= 0 ? n : null; };
  function color(value) {
    if (typeof value === 'number') return Number.isInteger(value) && value >= 0 && value <= 0xffffff
      ? '#' + value.toString(16).padStart(6, '0') : null;
    return typeof value === 'string' && /^#?[0-9a-f]{6}$/i.test(value)
      ? '#' + value.replace(/^#/, '').toLowerCase() : null;
  }
  function profile(hole, worldSeed) {
    const h = hole && typeof hole === 'object' ? hole : {};
    const massSolar = positive(h.massSolar), suppliedRadius = positive(h.schwarzschildKm);
    const derivedRadius = massSolar === null ? null : massSolar * RS;
    const schwarzschildKm = suppliedRadius ?? (Number.isFinite(derivedRadius) && derivedRadius > 0 ? derivedRadius : null);
    const rawSpin = number(h.spin), spin = rawSpin !== null && rawSpin >= 0 && rawSpin <= 1 ? rawSpin : null;
    const accretion = nonnegative(h.accretion), diskTemperatureK = positive(h.diskTemperatureK);
    const diskColor = color(h.diskRgb);
    const provenance = Object.freeze({
      massSolar: massSolar === null ? 'unavailable' : 'supplied',
      schwarzschildKm: suppliedRadius !== null ? 'supplied' : schwarzschildKm === null ? 'unavailable' : 'derived_from_supplied_mass',
      spin: spin === null ? 'unavailable' : 'supplied',
      accretion: accretion === null ? 'unavailable' : 'supplied',
      diskTemperatureK: diskTemperatureK === null ? 'unavailable' : 'supplied',
      diskColor: diskColor === null ? 'unavailable' : 'supplied_display_color'
    });
    return Object.freeze({ massSolar, schwarzschildKm, spin, accretion, diskTemperatureK, diskColor, provenance,
      gasSupplyStatus: accretion === null ? 'unknown' : accretion === 0 ? 'explicit_zero' : 'supplied',
      naturalOccurrenceClaimed: false });
  }
  const api = Object.freeze({ RS_KM_PER_SOLAR_MASS: RS, profile });
  root.EUBlackHole = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
