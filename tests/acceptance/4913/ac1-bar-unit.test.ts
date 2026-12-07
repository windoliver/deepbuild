import { describe, expect, it } from 'vitest';
import { UNIT_TEST, cargo, cargoErrors } from './helpers.ts';

const ID = '#4913.eb4227d7';

describe(`${ID} scene3d's unit test draws a bar over an instancer's slot`, () => {
  it(`${ID} cargo test -p deep-canvas-scene3d runs ${UNIT_TEST} and it passes`, () => {
    const r = cargo(['test', '--locked', '-p', 'deep-canvas-scene3d', '--lib', '--', '--exact', UNIT_TEST]);
    const out = r.stdout;
    const failed = out.match(/---- [\s\S]*?(?=\n\nfailures:|\n\ntest result)/)?.[0] ?? cargoErrors(r);
    expect(out, `${ID}: cargo test ran ${UNIT_TEST} and it passed (exit ${String(r.status)}):\n${failed.slice(0, 4000)}`).toContain(`test ${UNIT_TEST} ... ok`);
    expect(out, `${ID}: exactly that one test ran and passed`).toMatch(/test result: ok\. 1 passed; 0 failed/);
    expect(r.status, `${ID}: cargo test exits 0`).toBe(0);
  }, 7_200_000);
});
