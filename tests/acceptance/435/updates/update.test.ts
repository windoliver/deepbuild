import { describe, expect, it } from 'vitest';
import {
  AC, DOC, GATE_AT, GATE_V1_NODES, GATE_V2_NODES, GREEN, PANEL_V2_AT, RED, SHAPES_AT, colourAt, documentOf, gateV1, gateV2, importOf, isGreen, isRed,
  issuesOf, none, pictureOf, proof, requireMetal, rgb, seed, shapesV1, shapesV2, showCall, shown, shows, sub, useBins, useDir,
  type Imported, type JsonObject, type Planted,
} from './helpers.ts';

const bins = useBins();
const dir = useDir();

const pathOf = (nodes: readonly string[], name: string): string => `/nodes/${nodes.indexOf(name)}`;
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

function gateUpdate(planted: Planted | undefined, overrides?: JsonObject): { store: string; v2: string; replies: JsonObject[] } {
  const store = sub(dir(), planted ? `store-${planted}` : 'store');
  const v1 = seed(store, gateV1());
  const v2 = seed(store, gateV2());
  const replies = shows(bins.show(), dir(), store, [
    showCall(DOC(1), documentOf('A gate', 'gate', v1, overrides)),
    showCall(DOC(1), documentOf('A gate', 'gate', v2, overrides)),
  ], 'gate_v1.glb, then the same document on gate_v2.glb', planted);
  return { store, v2, replies };
}

function compareFailures(before: Imported, after: Imported): string[] {
  const failures: string[] = [];
  const v1 = (name: string): string | undefined => before.ids.get(pathOf(GATE_V1_NODES, name));
  const v2 = (name: string): string | undefined => after.ids.get(pathOf(GATE_V2_NODES, name));
  const moved: string[] = [];
  for (const name of ['frame', 'panel', 'latch']) {
    if (v1(name) === undefined) failures.push(`gate_v1.glb's import lists no ID for ${name} at ${pathOf(GATE_V1_NODES, name)}`);
    else if (v1(name) !== v2(name)) moved.push(`"${v1(name)}" (${name}, ${pathOf(GATE_V1_NODES, name)} in gate_v1.glb) reads "${v2(name)}" after the update (${pathOf(GATE_V2_NODES, name)} in gate_v2.glb)`);
  }
  if (moved.length > 0) failures.push(`the first ID that moved: ${moved.join('; then ')}`);
  const compare = after.compare;
  if (compare === null) return [...failures, 'the update to gate_v2.glb has no compare block'];
  const added = [v2('hinge')];
  const removed = [v1('handle')];
  const changed = [{ id: v1('panel'), what: ['transform'] }];
  if (!same(compare['added'], added)) failures.push(`compare.added is ${shown(compare['added'] ?? null)}, not exactly hinge's ${shown(added as string[])}`);
  if (!same(compare['removed'], removed)) failures.push(`compare.removed is ${shown(compare['removed'] ?? null)}, not exactly handle's ${shown(removed as string[])}`);
  if (!same(compare['changed'], changed)) failures.push(`compare.changed is ${shown(compare['changed'] ?? null)}, not exactly panel's ${JSON.stringify(changed)}`);
  return failures;
}

function idFailures(planted?: Planted): string[] {
  const { replies } = gateUpdate(planted);
  const failures: string[] = [];
  const before = importOf(replies[0]!, 'gate', failures, 'the show of gate_v1.glb');
  const after = importOf(replies[1]!, 'gate', failures, 'the update to gate_v2.glb');
  proof(`gate_v1.glb then gate_v2.glb${planted ? ` (planted ${planted})` : ''}: ids and compare`, {
    v1: before ? Object.fromEntries(before.ids) : null, v2: after ? Object.fromEntries(after.ids) : null, compare: after?.compare ?? null,
  });
  return before && after ? [...failures, ...compareFailures(before, after)] : failures;
}

describe(`${AC[19]} updating gate_v1.glb to gate_v2.glb keeps every other import ID and lists the change`, () => {
  it(`${AC[19]} frame, panel and latch keep their IDs, compare lists hinge added, handle removed and panel changed by transform; ids_in_file_order fails naming panel`, () => {
    requireMetal();
    none(idFailures(), 'the update keeps import IDs and lists exactly what changed');
    const planted = idFailures('ids_in_file_order');
    expect(planted.length, 'the planted importer that assigns IDs in file order fails this check').toBeGreaterThan(0);
    expect(planted.some((f) => f.startsWith('the first ID that moved') && f.includes('(panel,')), `its failure names panel, the first ID that moved: ${planted.join('; ')}`).toBe(true);
  }, 1_800_000);
});

function overrideFailures(planted?: Planted): string[] {
  const { store, v2, replies } = gateUpdate(planted, { handle: { base_color: GREEN }, panel: { base_color: RED } });
  const failures: string[] = [];
  const before = pictureOf(replies[0]!, store, 'the show of gate_v1.glb');
  if (typeof before === 'string') failures.push(before);
  else {
    const handle = colourAt(before, GATE_AT.handle, 4);
    const panel = colourAt(before, GATE_AT.panel, 6);
    proof('gate_v1.glb with its overrides: handle and panel colours', { handle, panel });
    if (!isGreen(handle)) failures.push(`on gate_v1.glb the override on handle doesn't draw: handle reads ${rgb(handle)}, not green`);
    if (!isRed(panel)) failures.push(`on gate_v1.glb the override on panel doesn't draw: panel reads ${rgb(panel)}, not red`);
  }
  const after = pictureOf(replies[1]!, store, 'the update to gate_v2.glb');
  if (typeof after === 'string') failures.push(after);
  else {
    const panel = colourAt(after, PANEL_V2_AT, 6);
    const hinge = colourAt(after, GATE_AT.hinge, 3);
    proof(`gate_v2.glb${planted ? ` (planted ${planted})` : ''}: panel and hinge colours`, { panel, hinge });
    if (!isRed(panel)) failures.push(`after the update the panel override no longer draws: panel reads ${rgb(panel)}, not red`);
    if (isGreen(hinge)) failures.push(`after the update the handle override draws on hinge: hinge reads ${rgb(hinge)}, green`);
  }
  const issues = issuesOf(replies[1]!);
  proof(`gate_v2.glb${planted ? ` (planted ${planted})` : ''}: issues`, issues);
  const at = (id: string): JsonObject | undefined => issues.find((i) => i['code'] === 'detached' && i['path'] === `items/gate/params/overrides/${id}`);
  const detached = at('handle');
  if (!detached) failures.push(`no detached issue names the handle override at items/gate/params/overrides/handle: issues ${shown(issues)}`);
  else {
    const actual = detached['actual'];
    const want = { state: 'detached', name: 'handle', update: v2 };
    if (detached['severity'] !== 'warning') failures.push(`the handle override's detached issue has severity ${shown(detached['severity'])}, not warning`);
    if (!same(detached['ids'], ['gate'])) failures.push(`the handle override's detached issue names ${shown(detached['ids'])}, not the item gate`);
    if (!same(actual, want)) failures.push(`the handle override's detached issue reads ${shown(actual)}, not ${JSON.stringify(want)}`);
  }
  if (at('panel')) failures.push(`the panel override, whose node gate_v2.glb keeps, reads detached: ${shown(at('panel'))}`);
  return failures;
}

describe(`${AC[20]} an override on a removed import ID reads detached; one on a kept ID still draws`, () => {
  it(`${AC[20]} the panel override still draws red, the handle override reads detached naming handle and the update; the two planted importers fail`, () => {
    requireMetal();
    none(overrideFailures(), 'the overrides after the update');
    const dropped = overrideFailures('override_dropped_silently');
    expect(dropped.some((f) => f.includes('handle')), `the planted importer that drops the override with no issue fails, naming handle: ${dropped.join('; ')}`).toBe(true);
    const repointed = overrideFailures('override_repointed');
    expect(repointed.some((f) => f.includes('hinge')), `the planted importer that re-points the override to hinge fails, naming hinge: ${repointed.join('; ')}`).toBe(true);
  }, 1_800_000);
});

function unnamedFailures(planted?: Planted): string[] {
  const store = sub(dir(), planted ? `store-${planted}` : 'store');
  const s1 = seed(store, shapesV1());
  const s2 = seed(store, shapesV2());
  const overrides = { '~1': { base_color: RED } };
  const replies = shows(bins.show(), dir(), store, [
    showCall(DOC(1), documentOf('Three shapes', 'shapes', s1, overrides)),
    showCall(DOC(1), documentOf('Three shapes', 'shapes', s2, overrides)),
  ], 'cube, sphere and cone, then sphere and cone', planted);
  const failures: string[] = [];
  const before = importOf(replies[0]!, 'shapes', failures, 'item shapes: the show of the three shapes');
  const after = importOf(replies[1]!, 'shapes', failures, 'item shapes: the update without the cube');
  proof(`unnamed siblings${planted ? ` (planted ${planted})` : ''}: ids`, { before: before ? Object.fromEntries(before.ids) : null, after: after ? Object.fromEntries(after.ids) : null });
  if (before && after) {
    const sphere = before.ids.get('/nodes/1');
    const cone = before.ids.get('/nodes/2');
    if (sphere !== '~1') failures.push(`item shapes: the sphere (/nodes/1) first imports as ${shown(sphere ?? null)}, not ~1, so the override written on ~1 isn't on it`);
    if (after.ids.get('/nodes/0') !== sphere) failures.push(`item shapes: the sphere's import ID ${shown(sphere ?? null)} reads ${shown(after.ids.get('/nodes/0') ?? null)} after the update`);
    if (after.ids.get('/nodes/1') !== cone) failures.push(`item shapes: the cone's import ID ${shown(cone ?? null)} reads ${shown(after.ids.get('/nodes/1') ?? null)} after the update`);
  }
  const picture = pictureOf(replies[1]!, store, 'item shapes: the update without the cube');
  if (typeof picture === 'string') failures.push(picture);
  else {
    const sphere = colourAt(picture, SHAPES_AT.sphere, 6);
    const cone = colourAt(picture, [SHAPES_AT.cone[0], -0.1, 0], 4);
    proof(`unnamed siblings${planted ? ` (planted ${planted})` : ''}: sphere and cone colours`, { sphere, cone });
    if (!isRed(sphere)) failures.push(`item shapes: the override written on ~1 no longer draws on the sphere, which reads ${rgb(sphere)}`);
    if (isRed(cone)) failures.push(`item shapes: the override written on ~1, the sphere, draws on the cone, which reads ${rgb(cone)}`);
  }
  return failures;
}

describe(`${AC[21]} unnamed siblings keep their import IDs by geometry hash when one is removed`, () => {
  it(`${AC[21]} the sphere and the cone keep ~1 and ~2 without the cube and the sphere's override stays on it; unnamed_by_index fails naming the item`, () => {
    requireMetal();
    none(unnamedFailures(), 'the unnamed siblings after the cube is removed');
    const planted = unnamedFailures('unnamed_by_index');
    expect(planted.some((f) => f.includes('item shapes') && f.includes('cone')), `the planted importer that matches unnamed siblings by index fails, naming the item: ${planted.join('; ')}`).toBe(true);
  }, 1_800_000);
});
