import { describe, expect, it } from 'vitest';
import { failsNaming, none, requireMetal, useDir, useGpu } from '../../423/helpers.ts';
import { MOVED_ROW, NODE_SCALE, TREES, forestGlb, treeRows, type Row } from './fixtures.ts';
import { AC, TIMEOUT, admittedMesh, arr, num, obj, probeOne, putFile, shown, viewOf, type JsonObject, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const ITEM = 'forest';
const ABOVE = { position: [0, 150, 60] as [number, number, number], target: [0, 0, 58] as [number, number, number], fov: 60 };

function expectedWorld(row: Row): number[] {
  const [x, y, z, w] = row.r as [number, number, number, number];
  const rot = [
    1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w),
    2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w),
    2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y),
  ];
  const m: number[] = [];
  for (let c = 0; c < 3; c++) { for (let r = 0; r < 3; r++) m.push(NODE_SCALE * rot[c * 3 + r]! * row.s[c]!); m.push(0); }
  m.push(NODE_SCALE * row.t[0]!, NODE_SCALE * row.t[1]!, NODE_SCALE * row.t[2]!, 1);
  return m;
}

function rowFailures(entry: JsonObject): string[] {
  const mesh = admittedMesh(entry, 'the forest');
  const instances = arr(mesh['instances'], 'the forest: probe.mesh.instances').map((v, i) => obj(v, `instances[${i}]`));
  expect(instances.length, `the forest's probe lists one instanced node: ${shown(mesh['instances'])}`).toBe(1);
  const node = String(instances[0]!['node']);
  const worlds = arr(instances[0]!['world'], 'instances[0].world');
  const failures: string[] = [];
  if (instances[0]!['rows'] !== TREES) failures.push(`${ITEM}#${node} lists ${String(instances[0]!['rows'])} rows, not ${TREES}`);
  treeRows().forEach((row, k) => {
    const got = arr(worlds[k], `${ITEM}#${node}.${k}: world`).map((v, i) => num(v, `${ITEM}#${node}.${k}: world[${i}]`));
    const want = expectedWorld(row);
    const worst = Math.max(...want.map((v, i) => Math.abs(v - got[i]!)));
    if (got.length !== 16 || !(worst <= 1e-4)) failures.push(`${ITEM}#${node}.${k} stands at (${got.slice(12, 15).join(', ')}), not (${want.slice(12, 15).join(', ')}); its world differs by ${worst}`);
  });
  const moved = arr(worlds[MOVED_ROW], 'the moved row').map((v) => Number(v)).slice(12, 15);
  if (Math.hypot(moved[0]! - 6, moved[1]!, moved[2]!) > 1e-6) failures.push(`${ITEM}#${node}.${MOVED_ROW}, moved (3, 0, 0) m by its row, stands at (${moved.join(', ')}) m, not (6, 0, 0) m`);
  return failures;
}

function drawFailures(reply: JsonObject): string[] {
  if (reply['code'] === 'unsupported_platform') expect.fail(`INCONCLUSIVE: the forest's view reports unsupported_platform; this is not a pass`);
  expect(reply['code'], `the forest's view was answered: ${shown(reply)}`).toBeUndefined();
  const frame = obj(arr(reply['frames'], 'frames')[0], 'frames[0]');
  const rows = arr(frame['draws'], 'frames[0].draws').map((d, i) => obj(d, `draws[${i}]`))
    .filter((d) => d['pass'] === 'color' && (d['of'] === ITEM || String(d['of']).startsWith(`${ITEM}#`)));
  const byPair = new Map<string, JsonObject[]>();
  for (const d of rows) { const key = `${String(d['mesh'])} with ${String(d['material'])}`; byPair.set(key, [...(byPair.get(key) ?? []), d]); }
  const failures: string[] = [];
  if (byPair.size !== 2) failures.push(`the forest draws ${byPair.size} (mesh, material) pairs, not the tree's 2: ${shown(rows)}`);
  for (const [pair, draws] of byPair) {
    if (draws.length !== 1) failures.push(`${pair} takes ${draws.length} draws, not one instanced draw`);
    const count = draws.reduce((sum, d) => sum + Number(d['instances']), 0);
    if (count !== TREES) failures.push(`${pair} draws ${count} trees, not ${TREES}: the count is wrong`);
  }
  return failures;
}

function forest(planted?: Planted): { rows: string[]; draws: () => string[] } {
  const bytes = forestGlb();
  const rows = rowFailures(probeOne(gpu(), dir(), bytes, 'the forest', planted));
  return {
    rows,
    draws: () => {
      requireMetal();
      return drawFailures(viewOf(gpu(), dir(), 'doc-435-forest', ITEM, putFile(dir(), bytes), ABOVE, { counts: true }));
    },
  };
}

describe(`${AC[4]} one node with EXT_mesh_gpu_instancing draws its 1,000 rows as instances`, () => {
  it(`${AC[4]} 1,000 trees in one instanced draw per (mesh, material), the row moved (3, 0, 0) m standing at (6, 0, 0) m under the node's scale 2`, () => {
    const f = forest();
    none(f.rows, 'each row stands at the node world × the row TRS');
    none(f.draws(), 'the forest draws 1,000 trees in one instanced draw per (mesh, material)');
  }, TIMEOUT);

  it(`${AC[4]} a planted import that ignores the extension draws one tree and fails on the count`, () => {
    requireMetal();
    const reply = viewOf(gpu(), dir(), 'doc-435-forest-ignored', ITEM, putFile(dir(), forestGlb()), ABOVE, { counts: true }, 'instancing_ignored');
    failsNaming(drawFailures(reply), ['the count is wrong'], 'the forest under instancing_ignored');
  }, TIMEOUT);

  it(`${AC[4]} a planted import that composes the row outside the node's transform puts that tree at (3, 0, 0) m and fails, naming the row`, () => {
    failsNaming(forest('instancing_outside_node').rows, [`${ITEM}#grove.${MOVED_ROW}`], 'the forest under instancing_outside_node');
  }, TIMEOUT);
});
