/* Снимок импортированного мира между картой и диаграммами в одной вкладке. */
(function (root) {
  'use strict';
  const MODELS = Object.freeze(['Classic', 'ClassicClimateV1', 'ClassicClimateV2', 'ClassicClimateV3', 'ClassicClimateV4']);
  const STORAGE_KEY = 'eu_catalog_snapshot_v1';
  function pageModel(query) {
    const explicit = query.get('model');
    // Ссылки старого сайта содержали только seed и означали V3.
    return MODELS.includes(explicit) ? explicit : query.has('seed') ? 'ClassicClimateV3' : 'ClassicClimateV4';
  }
  function modelOf(json) {
    const value = json.generationModel || json.generationType || 'Classic';
    return typeof value === 'object' ? String(value.generator || 'Classic') : String(value);
  }
  function save(json) {
    const id = root.crypto.randomUUID();
    root.sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ id, json }));
    return id;
  }
  function load(id) {
    if (!id) return null;
    let record;
    try { record = JSON.parse(root.sessionStorage.getItem(STORAGE_KEY) || 'null'); } catch (_) {}
    if (!record || record.id !== id || !record.json) throw new Error('catalog-snapshot-unavailable');
    return record.json;
  }
  function parse(text) {
    const json = JSON.parse(text);
    if (json && typeof json === 'object' && Object.hasOwn(json, 'compactHostPlanets')) {
      if (!root.EUCompactHostPlanets) throw new Error('compactHostPlanets codec unavailable');
      // Reject duplicate members before JSON.parse could discard them.
      return root.EUCompactHostPlanets.parseStrict(text);
    }
    return json;
  }
  const api = Object.freeze({ MODELS, pageModel, modelOf, save, load, parse });
  root.EUCatalogHandoff = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
