import { afterAll, describe, expect, it } from 'vitest';
import { makeHome, startHub } from '../806/helpers.ts';
import { callsWorld, cleanup, t26 } from '../2898/helpers.ts';
import { AC2, CANVAS_TARGET, GPU, HEADLESS, PLANT_CANVAS, blockedUnlessPlanted, canvasTarget, doctorIn, missingBinaryProblems, shown, type Binary, type Ran } from './helpers.ts';

afterAll(cleanup, 120_000);

interface Reading { because: string; missing: readonly Binary[]; right: Ran; planted: Ran }
let made: Promise<Reading[]> | undefined;
const readings = (): Promise<Reading[]> => (made ??= read());

async function read(): Promise<Reading[]> {
  const out: Reading[] = [];
  const both = async (home: string, tmp: string, built: readonly Binary[], missing: readonly Binary[], because: string) => {
    const env = { [CANVAS_TARGET]: canvasTarget(tmp, built) };
    out.push({ because, missing, right: await doctorIn(home, tmp, env), planted: await doctorIn(home, tmp, { ...env, DEEP_HUB_PLANT: PLANT_CANVAS }) });
  };
  const drawn = await callsWorld();
  try {
    await both(drawn.home, drawn.tmp, [], [GPU, HEADLESS], 'with a doc.patched in the record and neither binary built');
  } finally {
    await drawn.close();
  }
  const { tmp, home } = makeHome();
  const hub = await startHub(home);
  const patched = (await t26.events(hub)).filter((e) => e.kind === 'doc.patched');
  if (patched.length) throw Error(`${AC2} BLOCKED: a hub just started in a fresh home must hold no doc.patched, and its record holds ${patched.length}`);
  await both(home, tmp, [GPU], [HEADLESS], 'with deep-gpu built, deep-canvas-render not, and no doc.patched in the record');
  await both(home, tmp, [HEADLESS], [GPU], 'with deep-canvas-render built, deep-gpu not, and no doc.patched in the record');
  return out;
}

describe(`AC2 ${AC2} With a \`doc.patched\` in the record, or with one of the two binaries built, the item of a missing binary fails, naming the binary, and \`canvas.verdict\` fails. A planted doctor that never fails a missing canvas binary fails this test, naming the item`, () => {
  it(`AC2 ${AC2} with a doc.patched in the record, and with only deep-gpu or only deep-canvas-render built, deep doctor --json fails the item of each missing binary, naming the binary, and fails canvas.verdict`, async () => {
    const problems = (await readings()).flatMap((r) => missingBinaryProblems(AC2, r.right, r.missing, r.because));
    expect(problems, `${AC2} the doctor's canvas items once the canvas is in use`).toEqual([]);
  }, 1_800_000);

  it(`AC2 ${AC2} (planted doctor ${PLANT_CANVAS}) a doctor that never fails a missing canvas binary fails the same check in each of the three readings, naming the item`, async () => {
    for (const r of await readings()) {
      blockedUnlessPlanted(AC2, PLANT_CANVAS, r.planted);
      const problems = missingBinaryProblems(AC2, r.planted, r.missing, r.because);
      for (const { item } of r.missing) {
        expect(problems.some((p) => p.startsWith(AC2) && p.includes(`${item} must fail`)), `${AC2} ${r.because}, the check must fail on DEEP_HUB_PLANT=${PLANT_CANVAS}, naming ${item}: ${shown(r.planted)}`).toBe(true);
      }
    }
  }, 1_800_000);
});
