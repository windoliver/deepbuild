import { describe, expect, it } from 'vitest';
import {
  PLANTED_READ, estimateAtCheck, frameOverItsClassOnlyWithPlant, plantedPassOf, rankingFailures, readWithAndWithoutPlant, rowName, useDeepShow, useEvidence,
} from './helpers.ts';

const deepShow = useDeepShow();
const evidence = useEvidence();
const TAG = '#5876.272b8824';

const classLimitAbove = (estimateMs: number): number => Math.ceil(estimateMs * 1.05 * 1000) / 1000;

describe(`${TAG} frame_cost names the planted pass that puts the frame over its class`, () => {
  it(`${TAG} with eight full-frame puffs putting the frame over its class, the first row is their pass and its saves_ms is within 25% of the frame's measured drop without them`, () => {
    const bin = deepShow();
    const estimate = estimateAtCheck(bin, evidence());
    console.log(`the check's estimate ${estimate.gpu_ms} ms, its top contributors ${estimate.contributors.join(', ')}`);
    const reads = readWithAndWithoutPlant(bin, evidence(), classLimitAbove(estimate.gpu_ms), undefined);
    frameOverItsClassOnlyWithPlant(reads);
    const pass = plantedPassOf(reads);
    expect(rankingFailures(reads, pass), `frame_cost ranks the planted pass ${rowName(pass)} first, with saves_ms near the measured drop`).toEqual([]);
  }, 3_600_000);

  it(`${TAG} a planted read that ranks by the estimate alone, on the puffs the estimate prices below another pass, fails naming the planted pass's row`, () => {
    const bin = deepShow();
    const estimate = estimateAtCheck(bin, evidence());
    const reads = readWithAndWithoutPlant(bin, evidence(), classLimitAbove(estimate.gpu_ms), PLANTED_READ);
    frameOverItsClassOnlyWithPlant(reads);
    const pass = plantedPassOf(reads);
    expect(estimate.contributors[0], `the check's estimate ranks another contributor above the planted pass ${rowName(pass)}: ${estimate.contributors.join(', ')}`).not.toBe(pass['id']);
    const failures = rankingFailures(reads, pass);
    expect(failures.some((f) => f.startsWith('the first row is') && f.includes(rowName(pass))), `the planted read fails on its ranking, naming ${rowName(pass)}; its failures: ${failures.join('; ') || 'none'}`).toBe(true);
  }, 3_600_000);
});
