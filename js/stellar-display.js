/* Shared screen-space stellar visibility and wave envelopes; no catalogue mutation. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.EUStellarDisplay = api;
})(typeof globalThis === 'undefined' ? this : globalThis, function () {
  'use strict';
  const finite = Number.isFinite;
  const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const valid = row => row && [row.x, row.y, row.r].every(finite) && row.r > 0;
  const id = row => row.componentId || row.ref?.componentId || (row.ref?.kind === 'companion' ? 'B' : 'A');
  const group = row => row.system || row.ref?.system;
  function inFront(front, rear) {
    // Depth convention: larger value is closer to the viewer. An exactly
    // coplanar schematic tie gives the primary A the opaque foreground disk.
    if (finite(front.depth) && finite(rear.depth) && front.depth !== rear.depth) return front.depth > rear.depth;
    return id(front) === 'A' && id(rear) !== 'A';
  }
  function arrange(stars) {
    const frame = stars.filter(valid).map(row => ({ ...row, hidden: false, occluders: [] }));
    const systems = new Map();
    for (const row of frame) {
      const system = group(row);
      if (system == null) continue;
      const members = systems.get(system) || [];
      members.push(row); systems.set(system, members);
    }
    for (const row of frame) {
      row.occluders = (systems.get(group(row)) || []).filter(front => front !== row
        && front.opaque !== false && inFront(front, row)
        && Math.hypot(front.x - row.x, front.y - row.y) < (row.reach || row.r) + front.r);
      row.hidden = row.occluders.some(front => Math.hypot(front.x - row.x, front.y - row.y) + row.r <= front.r);
    }
    return frame;
  }
  function visibleAt(row, x, y) {
    return !row.hidden && !(row.occluders || []).some(front => Math.hypot(x - front.x, y - front.y) <= front.r);
  }
  function clip(ctx, row, width, height) {
    if (row.hidden) return false;
    for (const front of row.occluders || []) {
      // Intersect separate complements so several opaque disks form a union,
      // rather than the XOR holes produced by one combined even-odd path.
      ctx.beginPath(); ctx.rect(0, 0, width, height);
      ctx.moveTo(front.x + front.r, front.y); ctx.arc(front.x, front.y, front.r, 0, Math.PI * 2);
      ctx.clip('evenodd');
    }
    return true;
  }
  function pick(candidates, x, y, touch, stellarView) {
    // Keep the existing disk-before-convenience-pad policy. Hidden bodies and
    // covered portions of a partially visible companion cannot steal a click.
    return stellarView.pick(candidates.filter(row => visibleAt(row, x, y)), x, y, touch);
  }
  function waveProfile(radiusPx, ticks) {
    const r = Math.max(0, finite(radiusPx) ? radiusPx : 0);
    const time = finite(ticks) ? ticks : 0;
    const cycle = ((time / 1440) % 1 + 1) % 1;
    // Wave-only screen LOD. Body/core opacity is never multiplied by this fade.
    const alpha = smooth(3, 16, r);
    const pulse = Math.sin(Math.PI * cycle) ** 2;
    const cap = r * 5;
    const rings = [0, 1, 2].map(i => {
      const phase = (cycle + i / 3) % 1;
      return { radius: Math.min(cap, r * (2.2 + phase * 2.8)), alpha: alpha * .20 * phase * (1 - phase) ** 2 };
    });
    return { alpha, cycle, pulse, haloRadius: Math.min(cap, r * (2.6 + cycle * 2.4)), haloAlpha: alpha * .12 * pulse, rings };
  }
  return Object.freeze({ arrange, inFront, visibleAt, clip, pick, waveProfile });
});
