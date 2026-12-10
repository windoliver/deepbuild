import { describe, it } from 'vitest';
import {
  AC, type JsonObject, ROOMS, holdsNumber, irradianceProbe, none, reflectionProbe, refusalOf, requireMetal, roomsDoc, runGpu, shown, useDir, useGpu,
  view3dCall, writeJson,
} from './helpers.ts';

const ID = AC[3];
const bin = useGpu();
const dir = useDir();

function withProbes(reflection: number, irradiance: number, extra: JsonObject = {}): JsonObject {
  const items: Record<string, JsonObject> = {};
  for (let i = 0; i < reflection; i++) items[`refl${i}`] = reflectionProbe([-3.5 + i * 0.9, 1.5, 0], [1, 1, 1]);
  for (let i = 0; i < irradiance; i++) items[`irr${i}`] = irradianceProbe([-3.5 + i * 1.5, 1.5, 0], [1, 1, 1], { spacing: 0.5, bake: `bake.${i}` });
  return { ...roomsDoc({ probe: false, extraItems: items }), ...extra };
}

describe(`${ID} probe counts and classes`, () => {
  it(`${ID} nine reflection probes or five irradiance probes in one document are refused, naming the type's budget path and the count`, () => {
    requireMetal();
    const out = dir();
    const [nine, five] = runGpu(bin(), out, [
      view3dCall({ doc: writeJson(out, 'nine', withProbes(9, 0)), size: ROOMS.size }),
      view3dCall({ doc: writeJson(out, 'five', withProbes(0, 5)), size: ROOMS.size }),
    ]);
    const failures: string[] = [];
    for (const [reply, type, count] of [[nine!, 'reflection', 9], [five!, 'irradiance', 5]] as const) {
      const r = refusalOf(reply, `${count} ${type} probes`);
      if (!JSON.stringify(r).includes(`budget/probes/${type}`)) failures.push(`${count} ${type} probes: the refusal doesn't name budget/probes/${type}: ${shown(r)}`);
      if (!holdsNumber(r, count)) failures.push(`${count} ${type} probes: the refusal doesn't name the count ${count}: ${shown(r)}`);
    }
    none(failures, 'the refusals over the budget');
  }, 1_800_000);

  it(`${ID} a figure and a data view holding one probe are refused, naming the probe`, () => {
    requireMetal();
    const out = dir();
    const [figure, view] = runGpu(bin(), out, [
      view3dCall({ doc: writeJson(out, 'figure', withProbes(1, 0, { budget: { class: 'figure' } })), size: ROOMS.size }),
      view3dCall({ doc: writeJson(out, 'view', withProbes(1, 0, { profile: 'view' })), size: ROOMS.size }),
    ]);
    const failures: string[] = [];
    for (const [reply, what] of [[figure!, 'a figure'], [view!, 'a data view']] as const) {
      const r = refusalOf(reply, what);
      if (!JSON.stringify(r).includes('refl0')) failures.push(`${what}: the refusal doesn't name the probe refl0: ${shown(r)}`);
    }
    none(failures, 'the refusals by class');
  }, 1_800_000);
});
