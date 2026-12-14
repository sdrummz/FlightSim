// Fidelity flags. The airplane is the same. The mode chooses which
// terms are added and how hard the limits are.

export const FIDELITY = {
  arcade: {
    id: 'arcade',
    stall: 'soft',
    coordinationAssist: true,
    adverseYaw: false,
    groundEffect: false,
    extraPitchDamping: true,
    propEffects: false,
    spool: false,
    integrator: 'euler',
    densityExponent: 0.2,
    gearScale: 0.65,
    overspeedCrash: false,
    overstress: false,
    weathervane: false,
  },
  normal: {
    id: 'normal',
    stall: 'break',
    coordinationAssist: false,
    adverseYaw: true,
    groundEffect: true,
    extraPitchDamping: false,
    propEffects: false,
    spool: false,
    integrator: 'euler',
    densityExponent: 0.7,
    gearScale: 1,
    overspeedCrash: false,
    overstress: false,
    weathervane: false,
  },
  realistic: {
    id: 'realistic',
    stall: 'firm',
    coordinationAssist: false,
    adverseYaw: true,
    groundEffect: true,
    extraPitchDamping: false,
    propEffects: true,
    spool: true,
    integrator: 'heun',
    densityExponent: 0.7,
    gearScale: 1,
    overspeedCrash: true,
    overstress: true,
    weathervane: true,
  },
};

export function fidelityOf(inputs = {}, state = {}) {
  const id = inputs.fidelity ?? state.fidelity ?? 'normal';
  return FIDELITY[id] ?? FIDELITY.normal;
}
