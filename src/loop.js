export const FIXED_DT = 1 / 120;
export const MAX_FRAME_DT = 0.1;

export function consumeSteps(accumulator, frameDt) {
  const dt = Math.min(Math.max(frameDt, 0), MAX_FRAME_DT);
  const total = accumulator + dt;
  const steps = Math.floor(total / FIXED_DT);
  return {
    accumulator: total - steps * FIXED_DT,
    steps,
  };
}

export function startLoop(step, render) {
  let accumulator = 0;
  let steps = 0;
  let last = performance.now();
  let handle = 0;

  function tick(now) {
    handle = requestAnimationFrame(tick);
    const consumed = consumeSteps(accumulator, (now - last) / 1000);
    last = now;
    accumulator = consumed.accumulator;
    for (let i = 0; i < consumed.steps; i += 1) step(FIXED_DT);
    steps += consumed.steps;
    render({ steps, alpha: accumulator / FIXED_DT });
  }

  handle = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(handle);
}
