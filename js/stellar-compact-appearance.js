/* Exact compact-star appearance; presentation only, independent of catalog/orbit/flare clocks. */
(function (root) {
  'use strict';
  const TABLE = Object.freeze({
    white_dwarf: Object.freeze({ type: 'white_dwarf', tint: '#e8f0ff', bleach: .35, rotationPeriodTicks: 14400, pulsar: false }),
    neutron_star: Object.freeze({ type: 'neutron_star', tint: '#bfe0ff', bleach: .15, rotationPeriodTicks: 7200, pulsar: false }),
    pulsar: Object.freeze({ type: 'pulsar', tint: '#91b9ff', bleach: .25, rotationPeriodTicks: 3600, pulsar: true }),
    magnetar: Object.freeze({ type: 'magnetar', tint: '#e8f0ff', bleach: .35, rotationPeriodTicks: 900, pulsar: false })
  });
  const BASE = 'altermegasun.png', BEAM_PERIOD = 1440;
  function appearance(key) { return typeof key === 'string' && Object.hasOwn(TABLE, key) ? TABLE[key] : null; }
  function type(key) { return appearance(key)?.type || null; }
  function phase(rawTicks, period, identity) {
    if (!Number.isFinite(rawTicks)) return 0;
    let h = 0x811c9dc5;
    const text = String(identity ?? '');
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
    const offset = (h >>> 0) / 4294967296;
    const turns = (rawTicks % period) / period + offset;
    return turns - Math.floor(turns);
  }
  function rotationDegrees(key, rawTicks, identity = key) {
    const a = appearance(key);
    return a && Number.isFinite(rawTicks) ? 360 * phase(rawTicks, a.rotationPeriodTicks, identity) : 0;
  }
  function pulsePhase(key, rawTicks, identity = key) { return appearance(key)?.pulsar ? phase(rawTicks, BEAM_PERIOD, identity) : 0; }
  function pulseAlpha(key, rawTicks, identity = key) {
    if (!appearance(key)?.pulsar || !Number.isFinite(rawTicks)) return 0;
    return Math.sin(Math.PI * pulsePhase(key, rawTicks, identity)) ** 2;
  }
  function animationTicks(nowMilliseconds) {
    const ms = nowMilliseconds === undefined ? root.performance?.now?.() : nowMilliseconds;
    return Number.isFinite(ms) ? ms / 50 : 0; // 20 unscaled visual ticks/s; no simSpeed or catalog epoch.
  }

  /* Resources are lazy. Authored PNGs are never rewritten. Only one tiny tinted base per type is cached. */
  const images = new Map(), bases = new Map();
  const scriptSrc = root.document?.currentScript?.src;
  const assetBase = scriptSrc ? new URL('../assets/stars/', scriptSrc).href : 'assets/stars/';
  function image(name) {
    let entry = images.get(name);
    if (!entry) {
      entry = { image: null, ready: false };
      images.set(name, entry);
      if (typeof root.Image !== 'function') return null;
      const im = entry.image = new root.Image();
      im.onload = () => { entry.ready = im.naturalWidth > 0 && im.naturalHeight > 0; };
      im.onerror = () => { entry.ready = false; };
      im.src = assetBase + name;
    }
    return entry.ready || entry.image?.complete && entry.image.naturalWidth > 0 ? entry.image : null;
  }
  function tintedBase(a) {
    if (bases.has(a.type)) return bases.get(a.type);
    const original = image(BASE);
    if (!original) return null;
    let surface = null;
    if (typeof root.OffscreenCanvas === 'function') surface = new root.OffscreenCanvas(8, 8);
    else if (root.document) { surface = root.document.createElement('canvas'); surface.width = surface.height = 8; }
    const g = surface?.getContext('2d');
    if (!g) return null;
    g.imageSmoothingEnabled = false;
    g.fillStyle = a.tint; g.fillRect(0, 0, 8, 8);
    g.globalCompositeOperation = 'multiply'; g.drawImage(original, 0, 0, 8, 8);
    g.globalCompositeOperation = 'destination-in'; g.drawImage(original, 0, 0, 8, 8);
    // The same source-alpha silhouette is whitened; no opaque circular substitute is painted.
    g.globalCompositeOperation = 'source-atop'; g.globalAlpha = a.bleach;
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 8, 8);
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    bases.set(a.type, surface);
    return surface;
  }
  function createPainter(resources) {
    function layer(ctx, source, half, alpha, rotation = 0) {
      if (!source || alpha <= 0) return;
      ctx.save();
      try {
        ctx.globalAlpha *= alpha;
        if (rotation) ctx.rotate(rotation);
        ctx.drawImage(source, -half, -half, half * 2, half * 2);
      } finally { ctx.restore(); }
    }
    return function draw(ctx, options) {
      const o = options || {}, a = appearance(o.type);
      const { x, y, r } = o, alpha = o.alpha == null ? 1 : o.alpha;
      if (!ctx || !a || ![x, y, r, alpha].every(Number.isFinite) || r <= 0 || alpha <= 0) return false;
      const base = resources.base(a);
      if (!base) return false;
      const ticks = o.rawTicks === undefined ? animationTicks() : o.rawTicks;
      const identity = o.phaseKey ?? o.type, rotation = rotationDegrees(o.type, ticks, identity) * Math.PI / 180;
      ctx.save();
      try {
        if (o.clearRect && [o.clearRect.width,o.clearRect.height].every(Number.isFinite))
          ctx.clearRect(0,0,o.clearRect.width,o.clearRect.height);
        ctx.globalAlpha *= Math.min(1, alpha); ctx.translate(x, y); ctx.imageSmoothingEnabled = false;
        if (o.physical) {
          // The caller's exact radius also bounds PSR art in the physical map; picker geometry stays external.
          ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.clip();
        }
        if (a.pulsar) {
          // Wave-only screen LOD from task219. Base and PSR core layers below
          // retain their reviewed R4 alpha, source silhouette, radius and clock.
          const display = root.EUStellarDisplay || (typeof require === 'function' ? require('./stellar-display.js') : null);
          const wave = display.waveProfile(r, ticks);
          if (wave.alpha > 0) {
            const extent = o.physical ? r : Math.min(240, r * (2.6 + 2.4 * pulsePhase(o.type, ticks, identity)));
            layer(ctx, resources.layer('psr_2.png'), extent, wave.alpha * .12 * pulseAlpha(o.type, ticks, identity));
          }
          layer(ctx, resources.layer('psr_1.png'), r, 1);
          layer(ctx, resources.layer('psr_0.png'), r, .85, rotation);
        }
        layer(ctx, base, r, 1, rotation);
        return true;
      } finally { ctx.restore(); }
    };
  }
  const draw = createPainter({ base: tintedBase, layer: image });
  const api = Object.freeze({ BASE_TEXTURE: BASE, BASE_SOURCE_SIZE: 8, BEAM_PERIOD_TICKS: BEAM_PERIOD,
    appearance, type, animationTicks, rotationDegrees, pulsePhase, pulseAlpha, draw, createPainter });
  root.EUStellarCompactAppearance = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
