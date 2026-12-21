import { describe, expect, it } from 'vitest';
import {
  AC, DOC, TIMEOUT, answersAt, binOf, collectionHandle, footprint, handle, lit, none, probeHandles, played, sceneDoc, shadeParams, useBuilds, useTemp,
  type JsonObject, type Refusal, type Shade,
} from './helpers.ts';
import { FAN_TRIANGLES, REFUSAL_EXTRA, fanGltf, refusalItems } from './fixtures.ts';
import { ASKER_WRITES, asker } from './programs.ts';

const ID = AC[7];
useBuilds(['show']);
const temp = useTemp();

function refusalDoc(evidence: string, program: { bytes: Buffer }, fan: Buffer): JsonObject {
  return sceneDoc(evidence, {
    title: 'Requests the service refuses', span: '1s', items: refusalItems(fan), extra: REFUSAL_EXTRA, meshes: [{ name: 'fan_mesh', bytes: fan }],
    logic: { asker: { program, params: shadeParams(6, ASKER_WRITES) } },
  });
}

describe(`${ID} a request about an area light, a caster outside the light's sets or one past 1,024 triangles is refused in its answer, and the rest of the step is unchanged`, () => {
  it(`${ID} area_light names the light, not_a_caster the set and too_large the count 1,025, and the step's two other answers are the bytes they are when asked alone`, () => {
    const bin = binOf('show');
    const evidence = temp();
    const fan = fanGltf(FAN_TRIANGLES);
    const h = probeHandles(bin, evidence, refusalDoc(evidence, asker('refusal_probe', [], 6), fan), 'the refusals');
    const of = (id: string): number => handle(h, id, 'the refusals');
    const good = [footprint(of('sun45'), of('cube')), lit(of('sun45'), [2, 0, 0.5])];
    const mixed = [good[0]!, footprint(of('panel'), of('cube')), good[1]!, lit(of('panel'), [2, 0, 0.5]), footprint(of('sun45'), of('floor')), footprint(of('sun_big'), of('fan'))];
    const run = played(bin, evidence, DOC(9), refusalDoc(evidence, asker('refusals', [mixed, [], good], 6), fan), 4, 'the refusals', { regions: true });
    const together = answersAt(run.steps, 1, 'asker', 6, 'the mixed step');
    const alone = answersAt(run.steps, 3, 'asker', 6, 'the good requests alone');
    expect(together.length, 'step 1 reads an answer to each of step 0\'s six requests').toBe(6);
    expect(alone.length, 'step 3 reads the answers to step 2\'s two requests').toBe(2);
    const failures: string[] = [];
    const refused = (s: Shade, i: number, code: Refusal, names: number, what: string): void => {
      if (s.refused !== code || s.names !== names) failures.push(`request ${i} (${what}) is answered refused ${String(s.refused)} naming ${s.names}, want ${code} naming ${names}`);
    };
    refused(together[1]!, 1, 'area_light', of('panel'), 'a footprint under the area light panel');
    refused(together[3]!, 3, 'area_light', of('panel'), 'lit under the area light panel');
    refused(together[4]!, 4, 'not_a_caster', collectionHandle(h, 'blocks', 'the refusals'), 'a footprint of floor, outside sun45\'s caster set blocks');
    refused(together[5]!, 5, 'too_large', FAN_TRIANGLES, 'a footprint of the 1,025-triangle fan');
    [[0, 0], [2, 1]].forEach(([i, j]) => {
      if (together[i!]!.refused !== 'none') failures.push(`request ${i} (a good one) is refused ${String(together[i!]!.refused)}`);
      if (!together[i!]!.bytes.equals(alone[j!]!.bytes)) failures.push(`request ${i}'s answer beside the refused ones differs from its answer asked alone`);
    });
    none(failures, 'the refused requests and the step\'s other answers');
  }, TIMEOUT);
});
