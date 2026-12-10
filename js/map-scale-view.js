/* Exact distance charts over the site's schematic map. No catalog/RNG writes. */
(function (root, factory) {
  const api = factory();
  if (root) root.EUMapScale = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';
  function worldAt(camera, width, height, x, y) {
    return { x: camera.x + (x - width / 2) / camera.z, y: camera.y + (y - height / 2) / camera.z };
  }
  function measurements(g, frame, camera, width, height, pointer) {
    const cx = width / 2, cy = height / 2;
    const distance = (x1, y1, x2, y2) => g.chartDistanceKm(frame,
      worldAt(camera, width, height, x1, y1), worldAt(camera, width, height, x2, y2));
    return {
      spanPx: 100,
      centerDistanceKm: distance(cx - 50, cy, cx + 50, cy),
      verticalDistanceKm: distance(cx, cy - 50, cx, cy + 50),
      cursorDistanceKm: pointer && pointer.x >= 0 && pointer.y >= 0 && pointer.x <= width && pointer.y <= height
        ? distance(cx, cy, pointer.x, pointer.y) : null
    };
  }
  // A square coordinate overlay uses the horizontal scale at the screen center.
  // Distance readouts continue to invert the body's actual (possibly tilted) chart.
  function squareGridFrame(g, frame, camera, width, height) {
    const span = measurements(g, frame, camera, width, height).centerDistanceKm;
    return { projection: 'linear', origin: frame.origin, flattenY: 1, unitKm: frame.unitKm,
      scale: 100 * frame.unitKm / (span * camera.z), schematic: frame.schematic };
  }
  function gridLines(g, frame, camera, width, height, stepKm) {
    const step = stepKm / frame.unitKm;
    if (!(step > 0) || !Number.isFinite(step)) return [];
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    // Nonlinear inverse charts have extrema between viewport corners.
    for (let i = 0; i <= 32; i++) for (const [x, y] of [
      [width * i / 32, 0], [width * i / 32, height], [0, height * i / 32], [width, height * i / 32]
    ]) {
      const p = g.worldToPlane(frame, worldAt(camera, width, height, x, y));
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
    // Conservative padding also includes the tiny unsampled edge extrema.
    minX -= step; maxX += step; minY -= step; maxY += step;
    const lines = [];
    // Use one stride on both axes so the work limit preserves square-grid cells.
    const stride = Math.max(1, Math.ceil(Math.max(
      Math.floor(maxX / step) - Math.ceil(minX / step) + 1,
      Math.floor(maxY / step) - Math.ceil(minY / step) + 1) / 64));
    for (const axis of ['x', 'y']) {
      const lo = axis === 'x' ? minX : minY, hi = axis === 'x' ? maxX : maxY;
      const first = Math.ceil(lo / step), last = Math.floor(hi / step);
      // Bound work after an abrupt zoom/context switch; keep exact integer steps.
      for (let i = Math.ceil(first / stride) * stride; i <= last; i += stride) {
        const value = i * step;
        const a = axis === 'x' ? { x: value, y: minY } : { x: minX, y: value };
        const b = axis === 'x' ? { x: value, y: maxY } : { x: maxX, y: value };
        lines.push({ axis, value, a, b, major: i === 0, stride });
      }
    }
    return lines;
  }
  function curvePoints(g, frame, camera, width, height, a, b) {
    const project = p => {
      const w = g.planeToWorld(frame, p);
      return { x: width / 2 + (w.x - camera.x) * camera.z, y: height / 2 + (w.y - camera.y) * camera.z };
    };
    const out = [project(a)];
    function segment(p, q, pp, qq, depth) {
      const m = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, mm = project(m);
      if (depth < 9 && Math.hypot(mm.x - (pp.x + qq.x) / 2, mm.y - (pp.y + qq.y) / 2) > .35) {
        segment(p, m, pp, mm, depth + 1); segment(m, q, mm, qq, depth + 1);
      } else out.push(qq);
    }
    // Seed segments avoid missing symmetric curves through a nonlinear origin.
    let p = a, pp = out[0];
    for (let i = 1; i <= 16; i++) {
      const t = i / 16, q = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, qq = project(q);
      segment(p, q, pp, qq, 0); p = q; pp = qq;
    }
    return out;
  }
  // K = 1,000; M = 1,000,000. Keep two decimals after choosing the unit.
  function formatDistance(km, geometry, locale = 'en-US', russian = false, schematic = false) {
    const unit = schematic ? { key: 'map', km: 1 } : geometry.distanceUnit(km), labels = russian
      ? { km: 'км', au: 'а.е.', ly: 'св. лет', pc: 'пк', map: 'ед. карты' }
      : { km: 'km', au: 'AU', ly: 'ly', pc: 'pc', map: 'map units' };
    if (!Number.isFinite(km)) return { text: '-- ' + labels[unit.key], key: 'unknown' };
    const value = km / unit.km, absolute = Math.abs(value);
    let divisor = absolute >= 1e6 ? 1e6 : absolute >= 1e3 ? 1e3 : 1;
    if (divisor < 1e6 && Math.round(absolute / divisor * 100) >= 100000) divisor *= 1000;
    const prefix = divisor === 1e6 ? 'M' : divisor === 1e3 ? 'K' : '';
    const small = absolute > 0 && absolute < .01;
    const number = small ? value.toExponential(2).replace('.', (1.1).toLocaleString(locale).charAt(1))
      : (value / divisor || 0).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false });
    return { text: number + prefix + ' ' + labels[unit.key], key: unit.key + ':' + prefix + (small ? ':e' : '') };
  }
  function mount(canvas, options) {
    const ctx = canvas.getContext('2d'), g = options.geometry;
    const hud = document.getElementById('scaleHud'), button = document.getElementById('distanceGrid');
    const frameLabel = document.getElementById('scaleFrame');
    const outputs = ['scaleCenter', 'scaleCursor', 'scaleGridStep'].map(id => {
      const el = document.getElementById(id), old = document.createElement('span'), current = document.createElement('span');
      old.className = 'measureOld'; current.className = 'measureCurrent'; old.setAttribute('aria-hidden', 'true'); el.append(old, current);
      return { el, old, current, key: '' };
    });
    let enabled = false, previousTime = null, lastPaint = -Infinity, lastLayout = -Infinity, state = null;
    const layers = new Map();
    function setGrid(on) {
      enabled = !!on; button.setAttribute('aria-pressed', String(enabled)); lastPaint = -Infinity;
      return enabled;
    }
    button.addEventListener('click', () => setGrid(!enabled));
    function text(output, value, key) {
      if (output.key && output.key !== key) {
        output.old.textContent = output.current.textContent;
        output.old.style.transition = 'none'; output.old.style.opacity = '1';
        output.current.style.transition = 'none'; output.current.style.opacity = '0';
        // One layout only on unit/reference changes, never for numeric updates.
        void output.el.offsetWidth;
        output.old.style.transition = ''; output.current.style.transition = '';
        output.old.style.opacity = '0'; output.current.style.opacity = '1';
      }
      output.current.textContent = value; output.key = key;
    }
    const distance = (km, ru, frame) => formatDistance(km, g, options.locale(), ru, frame.schematic);
    function draw(now) {
      const camera = options.getCamera(), width = innerWidth, height = innerHeight;
      const frames = options.getFrames().filter(f => f.weight > .001);
      if (!frames.length) return;
      const dominant = frames.reduce((a, b) => a.weight >= b.weight ? a : b);
      const sample = measurements(g, dominant.frame, camera, width, height, options.getPointer());
      const stepKm = g.gridStepKm(sample.centerDistanceKm);
      state = { gridEnabled: enabled, camera: { ...camera }, frameKey: dominant.key, frame: dominant.frame,
        gridFrame: squareGridFrame(g, dominant.frame, camera, width, height),
        frameLabel: dominant.label, gridStepKm: stepKm, ...sample,
        frames: frames.map(f => ({ key: f.key, weight: f.weight })) };
      const dt = previousTime == null ? 1 / 60 : Math.min(.1, Math.max(0, (now - previousTime) / 1000)); previousTime = now;
      for (const layer of layers.values()) layer.target = 0;
      if (enabled) for (const f of frames) {
        const value = measurements(g, f.frame, camera, width, height);
        const step = g.gridStepKm(value.centerDistanceKm);
        const key = f.key + ':' + step;
        if (!layers.has(key)) layers.set(key, { frameKey: f.key, frame: f.frame, step, alpha: 0, target: 0 });
        const layer = layers.get(key); layer.frame = f.frame; layer.target = f.weight;
      }
      for (const [key, layer] of layers) {
        const currentFrame = frames.find(f => f.key === layer.frameKey);
        if (currentFrame) layer.frame = currentFrame.frame;
        layer.alpha += (layer.target - layer.alpha) * (1 - Math.exp(-dt * 12));
        if (layer.alpha < .003 && !layer.target) { layers.delete(key); continue; }
        if (layer.alpha < .003) continue;
        ctx.save(); ctx.beginPath(); ctx.rect(0, 0, width, height); ctx.clip();
        const gridFrame = squareGridFrame(g, layer.frame, camera, width, height);
        for (const line of gridLines(g, gridFrame, camera, width, height, layer.step)) {
          const points = curvePoints(g, gridFrame, camera, width, height, line.a, line.b);
          ctx.globalAlpha = layer.alpha * (line.major ? .32 : .13);
          ctx.strokeStyle = '#a5d4e9'; ctx.lineWidth = line.major ? 1 : .7; ctx.beginPath();
          points.forEach((p, i) => { if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); }); ctx.stroke();
        }
        ctx.restore();
      }
      if (enabled) {
        // The ruler is exactly the 100 CSS-pixel segment measured above.
        const x = width / 2, y = height / 2;
        ctx.save(); ctx.globalAlpha = .45; ctx.strokeStyle = '#bddce9'; ctx.lineWidth = 1; ctx.beginPath();
        ctx.moveTo(x - 50, y); ctx.lineTo(x + 50, y);
        for (const px of [x - 50, x, x + 50]) { ctx.moveTo(px, y - 4); ctx.lineTo(px, y + 4); }
        ctx.stroke(); ctx.restore();
      }
      if (now - lastPaint > 90) {
        lastPaint = now;
        const ru = options.isRussian(), center = distance(sample.centerDistanceKm, ru, dominant.frame);
        const cursor = sample.cursorDistanceKm == null ? null : distance(sample.cursorDistanceKm, ru, dominant.frame), step = distance(stepKm, ru, dominant.frame);
        const suffix = ':' + dominant.key + ':' + ru;
        frameLabel.textContent = dominant.label;
        text(outputs[0], (ru ? '100 px в центре: ' : '100 px at center: ') + center.text, center.key + suffix);
        text(outputs[1], (ru ? 'Центр → курсор: ' : 'Center → cursor: ') + (cursor ? cursor.text : '—'), (cursor?.key || 'none') + suffix);
        text(outputs[2], enabled ? (ru ? 'Шаг X в центре: ' : 'Grid X step at center: ') + step.text : (ru ? 'Сетка выключена' : 'Grid off'), (enabled ? step.key : 'off') + suffix);
        button.textContent = ru ? 'Сетка' : 'Grid';
        hud.setAttribute('aria-label', ru ? 'Масштаб и расстояния' : 'Scale and distances');
        hud.title = button.title = ru
          ? 'Квадратная координатная сетка; шаг откалиброван по горизонтали в центре. Расстояния вычисляются отдельно в указанной проекции; схематическая карта использует единицы карты. Курсор — расстояние от центра экрана.'
          : 'Square coordinate grid; spacing is calibrated horizontally at center. Distances are calculated separately in the named projection; schematic maps use map units. Cursor distance is from the screen center.';
      }
      if (now - lastLayout > 250) {
        lastLayout = now;
        const bar = document.querySelector('.bar');
        if (bar) hud.style.setProperty('--scale-hud-top', Math.round(bar.getBoundingClientRect().bottom + 10) + 'px');
      }
    }
    return { draw, setGrid, snapshot: () => state };
  }
  return { worldAt, measurements, squareGridFrame, gridLines, curvePoints, formatDistance, mount };
});
