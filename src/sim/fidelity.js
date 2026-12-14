// Fidelity flags. Phase 4 uses the normal model. Arcade and realistic
// keep the same force build and are tuned in a later phase.

export const FIDELITY = {
  arcade: {
    id: 'arcade',
    stall: 'soft',
    coordinationAssist: true,
    adverseYaw: false,
    groundEffect: false,
  },
  normal: {
    id: 'normal',
    stall: 'break',
    coordinationAssist: false,
    adverseYaw: true,
    groundEffect: true,
  },
  realistic: {
    id: 'realistic',
    stall: 'break',
    coordinationAssist: false,
    adverseYaw: true,
    groundEffect: true,
  },
};

export function fidelityOf(inputs = {}, state = {}) {
  const id = inputs.fidelity ?? state.fidelity ?? 'normal';
  return FIDELITY[id] ?? FIDELITY.normal;
}
