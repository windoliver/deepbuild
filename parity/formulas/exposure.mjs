export const tolerance = 1e-12;
export const source = 'Saturation-based photometric exposure at EV100 (ISO 2720, the design\'s Units: exposure in EV100): 1 ÷ (1.2 × 2^EV100)';
export const input = (random) => [-6 + 24 * random()];
export const reference = ([ev100]) => [1 / (1.2 * 2 ** ev100)];
