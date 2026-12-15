import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, prebuild, type JsonObject } from '../190/helpers.ts';
import { pack, packJson, type Lib, type OwnFixture } from '../416/interfaces/helpers.ts';
import { assemble } from '../416/interfaces/wat.ts';
import { CELL, RADAR_CELL, RIDGE, RIDGE_STEPS, ridgeParams, ridgePlan, ridgePlate, ridgeSeen } from '../959/fixtures.ts';
import { AC, IFACE, ITEM, bakeCall, checkCall, findSense, interfaceRuns, itemParams, judge, piece, run, type Fixture } from '../959/helpers.ts';
import { KIND } from '../959/model.ts';
import { EXPORT_NAMES, countsOf, driverText, heightsBytes, libraryText, pagesOf, scriptBytes, writesOf } from '../959/programs.ts';

prebuild(() => { logicBin(); });

const fixture = (): Fixture => ({ plate: ridgePlate(), params: ridgeParams(), plan: ridgePlan() });
const LABEL = 'sense_ignores_heights@1';
const MODULE = `lib:${LABEL.split('@')[0]}`;
const MARCH_STARTS_AT_ITS_FIRST_SAMPLE = '(local.set $i (i32.const 1))';
const MARCH_STARTS_AT_THE_CELL = '(local.set $i (local.get $n))';

function libraryThatNeverReadsAHeight(): string {
  const { text } = libraryText({ flat: true });
  expect(text.split(MARCH_STARTS_AT_ITS_FIRST_SAMPLE).length, 'the library text starts one march at its first sample, the one the planted library skips').toBe(2);
  return text.replace(MARCH_STARTS_AT_ITS_FIRST_SAMPLE, MARCH_STARTS_AT_THE_CELL);
}

function ownFixture(): OwnFixture {
  const f: Fixture = {
    plate: { cols: 17, rows: 17, spacing: 1, x0: -8, z0: -8, heights: new Float32Array(17 * 17) },
    params: { cell: CELL, radarCell: RADAR_CELL, spread: 1, players: [1], seed: 959n },
    plan: {
      sensors: 1, units: 1,
      steps: [[{ op: 'sensor', i: 0, row: { x: 0, z: 0, height: 2, range: 100, kind: KIND.eye, side: 0 } }, { op: 'unit', i: 0, row: { x: 0, z: 0, decloak: 0, side: 0, kind: 1, flags: 0 } }]],
    },
  };
  const script = scriptBytes(f.plate, f.params, f.plan);
  const heights = heightsBytes(f.plate);
  const c = countsOf(f.plate, f.params, f.plan);
  return {
    program: assemble('sense_ignores_heights_own', driverText(MODULE, c, pagesOf(script.length, heights.length)).text, 'program'), writes: writesOf(c) as never,
    assets: [script, heights], steps: 1, expect: { '0': { fog: Array.from({ length: c.fog }, () => 2), seen: [1] } },
  };
}

function pieceLinkingTheLibraryThatIgnoresTheHeights(f: Fixture): JsonObject {
  const lib: Lib = { name: LABEL, program: assemble('sense_ignores_heights', libraryThatNeverReadsAHeight(), 'library'), exports: EXPORT_NAMES, fixtures: [ownFixture()] };
  const assets: Record<string, string> = { [lib.program.sha]: lib.program.b64 };
  const params = itemParams(f, MODULE, { name: lib.name, asset: lib.program.sha }, assets);
  const packs = [packJson(pack('sensetwins', [lib], '1.0.0', 'installed'), assets)];
  return { seed: 959, packs, items: { [ITEM]: { kind: 'logic@1', params } }, assets };
}

describe(`${AC[1]} sight that a ridge blocks, judged at ADR 0094, 0095 and 0096's units`, () => {
  it(`${AC[1]} a planted library that ignores the heights sees behind the ridge and fails, naming the cell, with no fuel trap at ADR 0096's units`, () => {
    const f = fixture();
    const [planted] = run([bakeCall(pieceLinkingTheLibraryThatIgnoresTheHeights(f), RIDGE_STEPS)]);
    const wrong = judge(planted!, f, RIDGE_STEPS, `the ridge on ${LABEL}`).misses;
    expect(wrong.length, 'the judgement fails the library that ignores the heights').toBeGreaterThan(0);
    const first = wrong[0]!;
    expect([first.array, first.side, first.expected, first.actual], `its first miss is a cell it sees and the ray march doesn't, not a trap or a refusal: ${first.message}`).toEqual(['fog', 0, 'unseen', 'seen']);
    const [cx, cz] = first.sightCell!;
    expect(cz < RIDGE.rows[0] && !ridgeSeen(cx, cz), `sight cell (${cx}, ${cz}) lies behind the ridge, on ground the closed form leaves unseen`).toBe(true);
    expect(first.message, 'the failure names the cell').toContain(`sight cell (${cx}, ${cz})`);

    const found = findSense();
    expect(found.problems, `first_party lists a first-party pack that declares ${IFACE} with its reference library (the packs are ${found.packs.join(', ')})`).toEqual([]);
    const s = found.sense!;
    const p = piece(f, s);
    const [checked, baked] = run([checkCall(p), bakeCall(p, RIDGE_STEPS)]);
    expect(interfaceRuns(checked!, s.ref.name), `${s.ref.name} links through ${IFACE} with every fixture of ${IFACE} run on it and passed`).toEqual(s.iface.fixtures.map((x) => [x, 'PASS']).sort());
    expect(judge(baked!, f, RIDGE_STEPS, `the ridge on ${s.ref.name}`).misses.map((m) => m.message), 'the reference library passes the judgement the planted one fails').toEqual([]);
  }, TIMEOUT);
});
