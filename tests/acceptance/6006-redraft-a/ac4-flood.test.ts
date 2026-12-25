import { expect, it } from 'vitest';
import { CUBE_EXTRA, cubeItems } from '../6006/fixtures.ts';
import {
  DOC, SERVICE, TIMEOUT, answersAt, arr, binOf, footprint, handle, obj, played, probeHandles, sceneDoc, shadeParams, show, useBuilds, useTemp,
  type JsonObject, type Request,
} from '../6006/helpers.ts';
import { ASKER_WRITES, asker } from '../6006/programs.ts';

useBuilds(['show']);
const temp = useTemp();

const WHAT = 'the flood';
const ITEM_CAP = 16;
const ASKS_8 = 2;
const ASKS_9 = 4;

it('AC4 #6006.1b91e6ab a step that asks 9 footprints traps services, naming light.shade@1 and the count 9, where a step that asks 8 has all 8 answered by the next', () => {
  const bin = binOf('show');
  const evidence = temp();
  const scene = (name: string, batches: Request[][]): JsonObject => sceneDoc(evidence, {
    title: 'A step that asks too many footprints', span: '1s', items: cubeItems(), extra: CUBE_EXTRA,
    logic: { flood: { program: asker(name, batches, ITEM_CAP), params: shadeParams(ITEM_CAP, ASKER_WRITES) } },
  });
  const handles = probeHandles(bin, evidence, scene('flood_probe', []), WHAT);
  const ofTheCube = footprint(handle(handles, 'sun45', WHAT), handle(handles, 'cube', WHAT));
  const asks = (count: number): Request[] => Array.from({ length: count }, () => ofTheCube);
  const batches = Array.from({ length: ASKS_9 + 1 }, (_, k) => (k === ASKS_8 ? asks(8) : k === ASKS_9 ? asks(9) : []));

  const { steps, reply } = played(bin, evidence, DOC(41), scene('flood', batches), ASKS_9 + 1, WHAT, { regions: true });

  expect(answersAt(steps, ASKS_8 + 1, 'flood', ITEM_CAP, WHAT).map((a) => ({ refused: a.refused, outlines: a.outlines.length })), `step ${ASKS_8 + 1} reads the cube's one outline in each answer to step ${ASKS_8}'s 8 footprints`)
    .toEqual(asks(8).map(() => ({ refused: 'none', outlines: 1 })));
  const traps = arr(reply['traps'], `${WHAT}: traps`).map((t, i) => obj(t, `${WHAT}: traps[${i}]`));
  expect(traps.map((t) => ({ item: t['item'], step: t['step'], kind: t['kind'], service: t['service'], count: t['count'] })), `the run's one trap is step ${ASKS_9}'s 9 footprints: ${show(reply['traps'])}`)
    .toEqual([{ item: 'flood', step: ASKS_9, kind: 'services', service: SERVICE, count: 9 }]);
}, TIMEOUT);
