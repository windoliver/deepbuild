import { ISSUE_READINGS } from '../3694/helpers.mjs';

export const RUN_MEMORY = (process.platform === 'darwin' ? 8 : 24) * 2 ** 30;

export const readingsWithRoomFor = (runs) => Object.freeze({ ...ISSUE_READINGS, memory: Math.max(ISSUE_READINGS.memory, runs * RUN_MEMORY) });

export const described = ({ load, cores, memory }) => `load ${load} on ${cores} cores with ${(memory / 1e9).toFixed(1)} GB available (${(memory / RUN_MEMORY).toFixed(2)} runs of ${RUN_MEMORY / 2 ** 30} GiB)`;
