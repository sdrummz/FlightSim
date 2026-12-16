// A ground impact is a presentation beat, then the crash card.
// Overspeed and overstress skip the beat. The flight model is unchanged.

export const CRASH_BEAT = 1.75;

export function groundImpact(reason) {
  return reason === 'descent rate' || reason === 'wing strike';
}

export function crashSentence(reason) {
  if (reason === 'descent rate') return 'Hit the ground too hard.';
  if (reason === 'wing strike') return 'A wing hit the ground.';
  if (reason === 'overspeed') return 'Overspeed.';
  if (reason === 'overstress') return 'Overstress.';
  return reason || 'Crash';
}

export function advanceCrash(session, frameDt) {
  if (session?.phase !== 'crashing' || !session.crash) return session;
  const dt = Math.min(Math.max(Number(frameDt) || 0, 0), 0.1);
  session.crash.age += dt;
  if (session.crash.age >= CRASH_BEAT) session.phase = 'report';
  return session;
}
