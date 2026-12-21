import { describe, expect, it } from 'vitest';
import { REPO } from '../172/helpers.ts';
import { AC, GAME3D, HOURS, addNetToGame3d, buildSets, ceilingOf, overCeilingLine, readSets, scratchCheckout, setNamed, useScratch, webBench } from './helpers.ts';

useScratch();

describe(`${AC[6]} game3d's compressed size has a ceiling that a build adding net passes`, () => {
  it(`${AC[6]} web-export holds a ceiling for ${GAME3D} at or above its recorded size and benchmarks/web.mjs reports it under; a build whose ${GAME3D} also takes net raises its size past the ceiling and fails, naming ${GAME3D}, both sizes and the difference`, () => {
    const ceiling = ceilingOf(REPO, GAME3D);
    expect(ceiling, `the web-export task holds report.${GAME3D}_brotli_bytes`).not.toBeNull();
    const recorded = setNamed(readSets(), GAME3D).compressed;
    expect(recorded, `${GAME3D}'s recorded size is within its ceiling`).toBeLessThanOrEqual(ceiling!);
    const honest = webBench(REPO);
    expect(honest.report?.[`${GAME3D}_brotli_bytes`], `benchmarks/web.mjs reports ${GAME3D}'s size:\n${honest.out.slice(-3000)}`).toBe(recorded);
    expect(overCeilingLine(honest.out, GAME3D, recorded, ceiling!), `benchmarks/web.mjs names no ${GAME3D} over its ceiling`).toBeNull();

    const scratch = scratchCheckout('game3d-net', 1);
    addNetToGame3d(scratch.root);
    const planted = setNamed(buildSets(scratch, 'the checkout whose game3d takes net'), GAME3D);
    expect(planted.modules, `the planted build's ${GAME3D} holds net`).toContain('net');
    expect(ceilingOf(scratch.root, GAME3D), `the planted checkout keeps ${GAME3D}'s ceiling`).toBe(ceiling);
    expect(planted.compressed, `the planted ${GAME3D} is past its ceiling of ${ceiling}`).toBeGreaterThan(ceiling!);
    const run = webBench(scratch.root);
    const line = overCeilingLine(run.out, GAME3D, planted.compressed, ceiling!);
    expect(line, `benchmarks/web.mjs in the planted checkout has a line naming ${GAME3D}, ${planted.compressed}, ${ceiling} and ${planted.compressed - ceiling!}:\n${run.out.slice(-3000)}`).not.toBeNull();
  }, 6 * HOURS);
});
