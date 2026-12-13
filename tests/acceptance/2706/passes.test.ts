import { describe, it } from 'vitest';
import {
  AC, BLUR, MARCH, PREPASS, drive, failsNaming, framesOf, none, requireMetal, useDir, useGpu, writeJson, yardCall, yardDoc,
  type Plant, type ViewFrame,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

function contactPassFailures(frames: ViewFrame[]): string[] {
  const failures: string[] = [];
  for (const f of frames) {
    if (f.passes_ms === null) { failures.push(`frame ${f.frame} reports no pass timings`); continue; }
    for (const pass of [PREPASS, MARCH]) if (!f.passes_ms.has(pass)) failures.push(`frame ${f.frame} records no ${pass}`);
    if (f.passes_ms.has(BLUR)) failures.push(`frame ${f.frame} records ${BLUR}`);
  }
  return failures;
}

function aoOffContactFrames(plant?: Plant): ViewFrame[] {
  const out = dir();
  const doc = writeJson(out, 'yard', yardDoc());
  const [reply] = drive(gpu(), out, [yardCall(doc, 'none', { frames: 3, fps: 10, timings: true, capture: [] })], plant);
  return framesOf(reply!, `the yard with ao: none and a contact shadow${plant ? ` (--planted ${plant})` : ''}`);
}

describe(`${AC[1]} ao off with a contact shadow draws the prepass and the march and no blur`, () => {
  it(`${AC[1]} a frame with ao: none and a contact shadow records scene3d.ao_prepass and scene3d.ao and no scene3d.ao_blur in its pass timings`, () => {
    requireMetal();
    none(contactPassFailures(aoOffContactFrames()), 'the pass timings of the yard with ao: none and a contact shadow');
  }, 3_600_000);

  it(`${AC[1]} the merge base as the issue read it, which blurs a contact shadow with ao off, fails naming scene3d.ao_blur`, () => {
    requireMetal();
    failsNaming(contactPassFailures(aoOffContactFrames('ao_contact_blur')), [BLUR], 'deep-gpu --planted ao_contact_blur');
  }, 3_600_000);
});
