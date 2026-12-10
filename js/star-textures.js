/* Generated star surfaces; deliberately independent of catalog data and RNG.
 *
 * Lead integration (draw any existing corona separately):
 *   if (!EUStarTextures.draw(ctx, { type: key, diameterSun, x, y, r, alpha })) {
 *     // Draw the existing procedural disk here.
 *   }
 *
 * draw() is synchronous, starts lazy requests, and returns true if it drew a
 * texture. It preserves canvas state and multiplies the caller's globalAlpha.
 * Missing/invalid diameterSun uses the class's middle tier, never screen size.
 * For a static canvas, await preload(type, diameterSun), then redraw.
 * tiers(type) returns a Promise of copied manifest entries (or [] on failure).
 * Failed requests are cached for the page lifetime; no per-frame retry storm.
 * Loading this script alone makes no requests and installs no renderer hooks.
 */
(function (root) {
  'use strict';

  const doc = root.document;
  const scriptSrc = doc && doc.currentScript && doc.currentScript.src;
  const pageBase = (doc && doc.baseURI) || (root.location && root.location.href);
  // Capture currentScript now: it is usually null by the first draw call.
  const assetBase = scriptSrc
    ? new URL('../assets/star-textures/', scriptSrc).href
    : pageBase ? new URL('assets/star-textures/', pageBase).href : 'assets/star-textures/';
  // Maintained by tools/bust.py from the raw manifest and sorted WEBP hashes.
  const ASSET_SET_VERSION = '15f2a5f77b53a9d8e31af63b97a53f1d50b78cb0279440771a2cc04b98bc0131'; // eu-star-asset-set
  const assetURL = file => assetBase + file + '?v=' + ASSET_SET_VERSION;
  const images = new Map();
  const surfaces = new Map();
  const pending = new Map();
  const DISK_FRACTION = 0.92; // HALF in tools/star-textures.py; keep prominences.
  let manifest = null;
  let manifestPromise = null;
  let manifestFailed = false;

  function normalizeManifest(raw) {
    if (!raw || raw.version !== 1 || !raw.types || typeof raw.types !== 'object') {
      throw new Error('Unsupported star texture manifest');
    }
    const types = Object.create(null);
    Object.keys(raw.types).forEach(function (type) {
      const source = raw.types[type];
      if (!source || !Array.isArray(source.tiers)) return;
      const sorted = source.tiers.filter(function (tier) {
        return tier && typeof tier.file === 'string' && /^[a-z0-9_-]+\.webp$/i.test(tier.file) &&
          Number.isFinite(tier.diameterSun) && tier.diameterSun > 0 &&
          Number.isInteger(tier.size) && tier.size > 0;
      }).map(function (tier) {
        return { file: tier.file, size: tier.size, diameterSun: tier.diameterSun,
          granules: tier.granules };
      }).sort(function (a, b) { return a.diameterSun - b.diameterSun; });
      const tiers = sorted.filter(function (tier, i) {
        return i === 0 || tier.diameterSun !== sorted[i - 1].diameterSun;
      });
      if (tiers.length) types[type] = tiers;
    });
    return types;
  }

  function loadManifest() {
    if (!manifestPromise) {
      manifestPromise = Promise.resolve().then(function () {
        return root.fetch(assetURL('index.json'));
      }).then(function (response) {
        if (!response.ok) throw new Error('Star texture manifest HTTP ' + response.status);
        return response.json();
      }).then(function (raw) {
        manifest = normalizeManifest(raw);
        pending.forEach(function (diameter, type) { requestPair(type, diameter); });
        pending.clear();
        return manifest;
      }).catch(function () {
        manifestFailed = true;
        pending.clear();
        return null;
      });
    }
    return manifestPromise;
  }

  function imageFor(tier) {
    let entry = images.get(tier.file);
    if (entry) return entry;
    entry = { state: 'loading', image: null, promise: null };
    images.set(tier.file, entry);
    entry.promise = new Promise(function (resolve) {
      function finish(ok) {
        entry.state = ok ? 'ready' : 'error';
        if (entry.image) entry.image.onload = entry.image.onerror = null;
        resolve(entry);
      }
      try {
        const image = entry.image = new root.Image();
        image.onload = function () { finish(image.naturalWidth > 0 && image.naturalHeight > 0); };
        image.onerror = function () { finish(false); };
        image.decoding = 'async';
        image.src = assetURL(tier.file);
      } catch (_) { finish(false); }
    });
    return entry;
  }

  function selectPair(tiers, diameter) {
    let d = Number(diameter);
    if (!Number.isFinite(d) || d <= 0) d = tiers[Math.floor(tiers.length / 2)].diameterSun;
    if (d <= tiers[0].diameterSun) return { low: tiers[0], high: tiers[0], mix: 0 };
    for (let i = 1; i < tiers.length; i++) {
      const low = tiers[i - 1], high = tiers[i];
      if (d === high.diameterSun) return { low: high, high: high, mix: 0 };
      if (d < high.diameterSun) {
        const t = (d - low.diameterSun) / (high.diameterSun - low.diameterSun);
        return { low: low, high: high, mix: t * t * (3 - 2 * t) };
      }
    }
    const last = tiers[tiers.length - 1];
    return { low: last, high: last, mix: 0 };
  }

  function requestPair(type, diameter) {
    const tiers = manifest && manifest[type];
    if (!tiers) return null;
    const pair = selectPair(tiers, diameter);
    pair.a = imageFor(pair.low);
    pair.b = pair.low === pair.high ? pair.a : imageFor(pair.high);
    return pair;
  }

  function surfaceFor(size) {
    if (surfaces.has(size)) return surfaces.get(size);
    let canvas = null, ctx = null;
    try {
      if (typeof root.OffscreenCanvas === 'function') {
        canvas = new root.OffscreenCanvas(size, size);
        ctx = canvas.getContext('2d');
      }
    } catch (_) {}
    if (!ctx && doc) {
      try {
        canvas = doc.createElement('canvas');
        canvas.width = canvas.height = size;
        ctx = canvas.getContext('2d');
      } catch (_) {}
    }
    const surface = ctx ? { canvas: canvas, ctx: ctx } : null;
    surfaces.set(size, surface);
    return surface;
  }

  function blend(pair, r) {
    // Reuse a few power-of-two scratch surfaces instead of allocating per star
    // or blending full-resolution 512px images for tiny galaxy markers.
    const maxSize = Math.max(pair.low.size, pair.high.size);
    const pixels = 2 * r / DISK_FRACTION * Math.max(1, Number(root.devicePixelRatio) || 1);
    const size = Math.min(maxSize, Math.pow(2, Math.ceil(Math.log2(Math.max(16, pixels)))));
    const surface = surfaceFor(size);
    if (!surface) return pair.mix < 0.5 ? pair.a.image : pair.b.image;
    const ctx = surface.ctx;
    ctx.clearRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1 - pair.mix;
    ctx.drawImage(pair.a.image, 0, 0, size, size);
    // Weighted premultiplied RGBA addition gives a true crossfade, including
    // the transparent limb. Two source-over draws would dim the disk's alpha.
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = pair.mix;
    ctx.drawImage(pair.b.image, 0, 0, size, size);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    return surface.canvas;
  }

  function draw(ctx, options) {
    const o = options || {};
    const type = String(o.type || '');
    const x = Number(o.x), y = Number(o.y), r = Number(o.r);
    const opacity = o.alpha == null ? 1 : Number(o.alpha);
    if (!ctx || !type || !Number.isFinite(x) || !Number.isFinite(y) ||
        !Number.isFinite(r) || r <= 0 || !Number.isFinite(opacity) || opacity <= 0) return false;
    if (!manifest) {
      if (!manifestFailed) pending.set(type, o.diameterSun);
      loadManifest();
      return false;
    }
    const pair = requestPair(type, o.diameterSun);
    if (!pair) return false;
    const aReady = pair.a.state === 'ready', bReady = pair.b.state === 'ready';
    if (!aReady && !bReady) return false;
    ctx.save();
    try {
      // A single ready tier is also useful while its neighbor loads or fails.
      const source = aReady && bReady && pair.a !== pair.b
        ? blend(pair, r) : aReady ? pair.a.image : pair.b.image;
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha *= Math.min(1, opacity);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      const half = r / DISK_FRACTION;
      ctx.drawImage(source, x - half, y - half, half * 2, half * 2);
      return true;
    } catch (_) { return false; }
    finally { ctx.restore(); }
  }

  function preload(type, diameterSun) {
    return loadManifest().then(function () {
      const pair = requestPair(String(type || ''), diameterSun);
      if (!pair) return false;
      return Promise.all([pair.a.promise, pair.b.promise]).then(function (entries) {
        return entries.some(function (entry) { return entry.state === 'ready'; });
      });
    });
  }

  function tiersFor(type) {
    return loadManifest().then(function (types) {
      return ((types && types[String(type || '')]) || []).map(function (tier) {
        return Object.assign({}, tier);
      });
    });
  }

  const api = Object.freeze({ draw: draw, preload: preload, tiers: tiersFor });
  root.EUStarTextures = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
