// Picture size is the heat knob. A fanless laptop spends its budget on
// pixels, and a Retina buffer at devicePixelRatio 2 is four times the
// CSS frame. Balanced keeps the same frame rate and cuts that buffer.

export const PICTURES = {
  sharp: { id: 'sharp', scaleCap: 2, minFrame: 0 },
  balanced: { id: 'balanced', scaleCap: 1.35, minFrame: 0 },
  cool: { id: 'cool', scaleCap: 1, minFrame: 1 / 30 },
};

export function pictureOf(id) {
  return PICTURES[id] ?? PICTURES.balanced;
}

export function backingScale(devicePixelRatio, picture = PICTURES.balanced) {
  const dpr = Math.max(1, Number(devicePixelRatio) || 1);
  const cap = picture?.scaleCap ?? PICTURES.balanced.scaleCap;
  return Math.min(dpr, cap);
}

export function shouldPaint(elapsed, picture = PICTURES.balanced) {
  const minFrame = picture?.minFrame ?? 0;
  if (minFrame <= 0) return true;
  return elapsed >= minFrame - 0.002;
}
