/* Side changes happen only while the label is transparent. */
(function (root) {
  'use strict';
  const states = new WeakMap();
  const DURATION = .25;
  function step(previous, side, elapsed) {
    side = side < 0 ? -1 : 1;
    const state = previous || { side, desired: side, phase: 'idle', progress: 0, alpha: 1 };
    state.desired = side;
    let remaining = Number.isFinite(elapsed) ? Math.max(0, elapsed) : 0;
    if (state.phase === 'idle' && state.desired !== state.side) {
      state.phase = 'out'; state.progress = 0;
    }
    while (state.phase !== 'idle' && remaining > 0) {
      const used = Math.min(remaining, DURATION - state.progress);
      state.progress += used; remaining -= used;
      state.alpha = state.phase === 'out' ? 1 - state.progress / DURATION : state.progress / DURATION;
      if (state.progress < DURATION) break;
      state.progress = 0;
      if (state.phase === 'out') {
        state.side = state.desired; state.phase = 'in'; state.alpha = 0;
      } else {
        state.phase = state.desired === state.side ? 'idle' : 'out'; state.alpha = 1;
      }
    }
    return state;
  }
  function update(body, side, elapsed) {
    const state = step(states.get(body), side, elapsed);
    states.set(body, state);
    return state;
  }
  const api = { step, update, duration: DURATION };
  root.EULabelTransition = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
