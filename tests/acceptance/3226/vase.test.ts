import { describe, expect, it } from 'vitest';
import {
  PLANTED_BOUNDS_OVERLAP, TABLE_EDGE, TIMEOUT, UNBALANCED, VASE_Y, VASE_Z, audited, auditedAfterPatch, brief, distanceFailures, faultKey, fixOps, issueKeys,
  none, passFailures, placedBy, raised, sceneCheck, some, useBuild, useFolders, vaseOnTable,
} from './helpers.ts';

const ID = '#3226.6bbb8d8d';
const bin = useBuild();
const folder = useFolders();
const PAST = TABLE_EDGE + 0.02;
const UNBALANCED_VASE = faultKey(UNBALANCED, ['table', 'vase']);

describe(`${ID} a vase on a table's edge`, () => {
  it(`${ID} a vase 0.2 m across with its centre 0.02 m inside the table's edge passes`, () => {
    const row = audited(bin(), folder(), { doc: vaseOnTable(TABLE_EDGE - 0.02), check: sceneCheck() }, 'the vase 0.02 m inside');
    none(passFailures(row, 'the scene audit of the vase 0.02 m inside the edge'), 'the vase with its centre over the table passes');
  }, TIMEOUT);

  it(`${ID} with its centre 0.02 m past the edge it fails geometry.unbalanced naming the vase, the table and 0.02 m; its fix applied leaves only the fixture's other issues; the planted bounds-overlap audit fails this test`, () => {
    const what = 'the scene audit of the vase 0.02 m past the edge';
    const audit = { doc: vaseOnTable(PAST), check: sceneCheck() };
    const row = audited(bin(), folder(), audit, 'the vase 0.02 m past');
    none(distanceFailures(row, UNBALANCED, ['table', 'vase'], 0.02, 1e-9, what), 'the vase past the edge fails as unbalanced, naming the vase, the table and 0.02 m');
    const failure = raised(row).find((i) => faultKey(i.code, i.ids) === UNBALANCED_VASE)!;
    const ops = fixOps(failure);
    expect(ops, `the unbalanced vase's fix is patch ops: ${brief(failure.raw['fix'])}`).not.toBeNull();
    const [x, y, z] = placedBy(ops!, 'vase', [PAST, VASE_Y, VASE_Z], "the unbalanced vase's fix");
    const moved = Math.hypot(x - PAST, y - VASE_Y, z - VASE_Z);
    expect(moved >= 0.02 - 1e-9 && moved <= 0.02 + 1e-3, `the fix moves the vase back over the table by the least distance, 0.02 m; it moves it ${moved} m to (${x}, ${y}, ${z})`).toBe(true);
    const after = auditedAfterPatch(bin(), folder(), audit, ops!, 'the vase after its fix');
    const others = issueKeys(row).filter((k) => k !== UNBALANCED_VASE);
    expect(issueKeys(after), "the second audit returns the fixture's other issues and nothing else").toEqual(others);
    const planted = audited(bin(), folder(), { ...audit, planted: PLANTED_BOUNDS_OVERLAP }, 'the vase under the planted audit');
    some(distanceFailures(planted, UNBALANCED, ['table', 'vase'], 0.02, 1e-9, `${what} under ${PLANTED_BOUNDS_OVERLAP}`), 'the planted audit that asks only whether the bounds overlap the table top fails this test');
  }, TIMEOUT);
});
