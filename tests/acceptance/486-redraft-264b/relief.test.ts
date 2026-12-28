import { describe, expect, it } from 'vitest';
import {
  AC4, CAMERA, STUDIO_SKY, SUN, bumpCall, errorsOf, issueNames, material, materialOperator, plate, playLive, sessionPayload, sessionRow, shown,
  useDeepGpu, useTempDir, type JsonObject,
} from './helpers.ts';

const bin = useDeepGpu();
const dir = useTempDir();

const CHALK: JsonObject = { base_color: [1, 1, 1, 1], metallic: 0, roughness: 1, specular_level: 0 };
const HEIGHT: JsonObject = {
  uv: { op: 'uv0@1', args: {} }, v: { op: 'split@1', args: { x: 'uv', pick: 'y' } }, h: { op: 'mul@1', args: { a: 'v', b: 0.2 } },
};

const reliefPayload = (): JsonObject => sessionPayload('relief', {
  cam: CAMERA, sky: STUDIO_SKY, sun: SUN,
  relief: materialOperator('#486 AC4: relief from height 0.2 × uv0.v m by core.bump@1.', { ...HEIGHT, relief_call: bumpCall('h') }, { normal: 'relief_call.normal' }),
  chalk: material(CHALK, 'relief'), plate: plate('chalk'),
});
const loopedPayload = (): JsonObject => sessionPayload('relief-loop', {
  cam: CAMERA, sky: STUDIO_SKY, sun: SUN,
  relief_loop: materialOperator('#486 AC4: core.bump@1 called inside a repeat with a stop_if.', {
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
  chalk: material(CHALK, 'relief_loop'), plate: plate('chalk'),
});

describe(`${AC4} core.bump@1 gives relief from a height graph`, () => {
  it(`${AC4} a call to core.bump@1 inside a repeat that has a stop_if is refused with operator_kind_rule, naming the call, while the same call outside a loop raises no operator_kind_rule, on the noop lane`, () => {
    const live = playLive(bin(), dir(), 2, [{ session: 's_relief', payload: reliefPayload() }, { session: 's_relief_loop', payload: loopedPayload() }], []);
    const kindRuleNamingTheCall = (row: JsonObject): JsonObject[] => errorsOf(row).filter((i) => i['code'] === 'operator_kind_rule' && i['severity'] === 'error' && issueNames(i, 'relief_call'));
    const looped = sessionRow(live, 's_relief_loop');
    expect(looped['state'], `the call inside a repeat with a stop_if is refused at check: ${shown(looped)}`).toBe('refused');
    expect(kindRuleNamingTheCall(looped).length, `an operator_kind_rule error names the call relief_call: ${shown(looped['issues'])}`).toBeGreaterThan(0);
    const relief = sessionRow(live, 's_relief');
    expect(kindRuleNamingTheCall(relief), `the same call outside a loop raises no operator_kind_rule naming it: ${shown(relief)}`).toEqual([]);
  }, 3_600_000);
});
