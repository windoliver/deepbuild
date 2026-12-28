import { describe, expect, it } from 'vitest';
import {
  AC, FRONT_LIGHT, UV, VIEW, bumpCall, issueNames, issuesOf, liveCall, liveOf, material, materialOp, plate, runNoop, sceneDoc, sessionRow, shown, useDir,
  useGpu, writeJson, type JsonObject,
} from './helpers.ts';

const ID = AC[4];
const bin = useGpu();
const dir = useDir();

const CHALK: JsonObject = { base_color: [1, 1, 1, 1], metallic: 0, roughness: 1, specular_level: 0 };
const HEIGHT: JsonObject = { ...UV, h: { op: 'mul@1', args: { a: 'v', b: 0.2 } } };

const flatCallDoc = (): JsonObject => sceneDoc('relief', {
  ...FRONT_LIGHT(),
  relief: materialOp('#486 AC4: relief from height 0.2 × uv0.v m by core.bump@1.', { ...HEIGHT, relief_call: bumpCall('h') }, { normal: 'relief_call.normal' }),
  chalk: material(CHALK, 'relief'),
  plate: plate('chalk'),
});
const loopedCallDoc = (): JsonObject => sceneDoc('relief-loop', {
  ...FRONT_LIGHT(),
  relief_loop: materialOp('#486 AC4: core.bump@1 called inside a repeat with a stop_if.', {
    ...HEIGHT,
    march: {
      op: 'repeat@1',
      args: {
        count: 4, index: 'k', accumulate: { acc: 0 },
        body: {
          relief_call: bumpCall('h'),
          nz: { op: 'split@1', args: { x: 'relief_call.normal', pick: 'z' } },
          acc: { op: 'add@1', args: { a: 'acc', b: 'nz' } },
          stop: { op: 'ge@1', args: { a: 'acc', b: 2 } },
        },
        stop_if: 'stop',
      },
    },
    col: { op: 'compose@1', args: { x: 'march.acc', y: 'march.acc', z: 'march.acc' } },
  }, { base_color: 'col' }),
  chalk: material(CHALK, 'relief_loop'),
  plate: plate('chalk'),
});

describe(`${ID} core.bump@1 where pixels may stop at different steps`, () => {
  it(`${ID} a call to core.bump@1 inside a repeat that has a stop_if is refused, naming the call, while the same call outside a loop checks, on the noop lane`, () => {
    const out = dir();
    const sessions = [
      { session: 'bump_flat', doc: writeJson(out, 'bump_flat', flatCallDoc()), size: VIEW },
      { session: 'bump_loop', doc: writeJson(out, 'bump_loop', loopedCallDoc()), size: VIEW },
    ];
    const live = liveOf(runNoop(bin(), out, liveCall(2, sessions, [])), 'the two relief documents on the noop lane');
    const flat = sessionRow(live, 'bump_flat');
    expect(flat['state'], `the call outside a loop checks: ${shown(flat)}`).toBe('live');
    const loop = sessionRow(live, 'bump_loop');
    expect(loop['state'], `the call inside the repeat with a stop_if is refused at check: ${shown(loop)}`).toBe('refused');
    const named = issuesOf(loop).some((i) => i['code'] === 'operator_kind_rule' && issueNames(i, 'relief_call'));
    expect(named, `an operator_kind_rule issue names the call relief_call: ${shown(loop['issues'])}`).toBe(true);
  }, 3_600_000);
});
