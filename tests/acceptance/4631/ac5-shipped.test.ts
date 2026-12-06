import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'vitest';
import { FLOOR, MEASURED, SHIPPED, boardDoc, brief, deepShowRun, failsNaming, isObject, none, referenceModels, refusalNaming, scenario, sealFailures, shipped, showCall, termsOf, useDeepShow, useScratch, type JsonObject } from './helpers.ts';

const deepShow = useDeepShow();
const scratch = useScratch();
const GPU_TERMS = ['ns_per_pass', 'ns_per_vertex', 'ns_per_item'];

function shippedFileFailures(file: JsonObject, models: readonly string[]): string[] {
  const out: string[] = [];
  const fingerprint = isObject(file['fingerprint']) ? file['fingerprint'] : {};
  if (!models.includes(String(fingerprint['model']))) out.push(`the file's machine ${brief(fingerprint['model'])} is no reference Mac`);
  const terms = termsOf(file);
  for (const pass of MEASURED) {
    const t = terms[pass];
    const fixed = isObject(t) ? t['ns_per_pass'] : undefined;
    if (typeof fixed !== 'number' || !Number.isFinite(fixed) || fixed <= 0) out.push(`${pass}: no fixed part (ns_per_pass is ${brief(fixed)})`);
  }
  for (const [name, t] of Object.entries(terms)) {
    if (!isObject(t) || t['ns_per_px'] !== FLOOR) continue;
    if (!GPU_TERMS.some((k) => typeof t[k] === 'number' && (t[k] as number) > 0)) out.push(`${name}: priced at nothing, a time a pixel at the floor and no other GPU term`);
  }
  return out;
}

describe('AC5 the shipped coefficients carry a fixed part for each pass the bench measures, and seal', () => {
  it('AC5 crates/deep-canvas/costs.json from a reference Mac has an ns_per_pass for each of the 7 measured passes and seals', async () => {
    const file = shipped();
    console.log(`AC5 the shipped passes: ${JSON.stringify(Object.fromEntries(MEASURED.map((p) => [p, termsOf(file)[p]])))}`);
    none(shippedFileFailures(file, await referenceModels()), 'the shipped coefficients');
    none(sealFailures(deepShow(), SHIPPED, scratch()), 'the shipped file seals');
    const builtIn = deepShowRun(deepShow(), null, scenario(scratch(), [showCall(boardDoc())]));
    none(builtIn.first?.['ok'] === true ? [] : [`deep-show refuses its own coefficients: ${brief(builtIn.first)} ${builtIn.stderr}`], 'the build\'s own coefficients seal');
  });

  it('AC5 the shipped file with effects.glow\'s fixed part removed fails, and the seal refuses it naming effects.glow', async () => {
    const file = shipped();
    const glow = termsOf(file)['effects.glow'];
    if (isObject(glow)) { delete glow['ns_per_pass']; glow['ns_per_px'] = FLOOR; delete glow['ns_per_vertex']; delete glow['ns_per_item']; }
    const path = join(scratch(), 'no-glow-fixed.json');
    writeFileSync(path, `${JSON.stringify(file, null, 2)}\n`);
    failsNaming(shippedFileFailures(file, await referenceModels()), ['effects.glow'], 'the shipped file without glow\'s fixed part');
    none(refusalNaming(deepShow(), path, scratch(), 'effects.glow'), 'the seal refuses the file without glow\'s fixed part');
  });
});
