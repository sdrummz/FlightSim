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

export function frameBudget(accumulator, frameDt, paused = false) {
  if (paused) return { accumulator: 0, steps: 0 };
  return consumeSteps(accumulator, frameDt);
}

export function startLoop(step, render, isPaused = () => false) {
  let accumulator = 0;
  let steps = 0;
  let last = performance.now();
  let handle = 0;

  function tick(now) {
    handle = requestAnimationFrame(tick);
    const paused = Boolean(isPaused());
    const frameDt = (now - last) / 1000;
    const consumed = frameBudget(accumulator, frameDt, paused);
    last = now;
    accumulator = consumed.accumulator;
    if (paused) step(0);
    else {
      for (let i = 0; i < consumed.steps; i += 1) {
        step(FIXED_DT);
        if (isPaused()) break;
        steps += 1;
      }
    }
    render({
      steps,
      alpha: paused ? 0 : accumulator / FIXED_DT,
      paused,
      frameDt,
    });
  }

  handle = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(handle);
}
