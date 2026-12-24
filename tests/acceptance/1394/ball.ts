import { estimateOf, fogBall, samplesOf, type Estimate, type JsonObject, type Medium, type V3 } from './helpers.ts';

export const RADIUS = 1;
export const ORIGIN: V3 = [0.3, 0, -2];
export const DIR: V3 = [0, 0, 1];
export const CHORD = 2 * Math.sqrt(RADIUS ** 2 - 0.3 ** 2);
export const MEDIUM: Medium = { sigma_a: [0.1, 0.15, 0.2], sigma_s: [0.9, 0.8, 0.6], density: 1, phase: 'hg', g: 0.5 };
export const walkCall = (samples: number, seed: number, roulette: boolean): JsonObject => ({ call: 'medium', mode: 'walk', volume: fogBall(RADIUS, MEDIUM), origin: ORIGIN, dir: DIR, samples, seed, roulette });
export const shareOf = (reply: JsonObject, share: string, samples: number, what: string): Estimate => estimateOf(samplesOf(reply, samples, what)[share], `${what}: ${share}`);
