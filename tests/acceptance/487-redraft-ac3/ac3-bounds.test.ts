import { describe, it } from 'vitest';
import {
  AC, AUDIT_DOC, GRASS, TIMEOUT, auditRow, auditScenario, blade, box, failsNaming, grassDoc, matte, mentions, none, only, orthoWorld, readIds,
  refusalOf, requireMetal, runGpu, runShow, shown, storedScene, swayMaterial, swayOperator, useDir, useGpu, useShow, view3dCall, writeJson,
  type Ids, type JsonObject, type Planted,
} from '../487/helpers.ts';

const ID = AC[3];
const gpu = useGpu();
const show = useShow();
const dir = useDir();
const EDGE = 'grass_edge';
const LEFT_EDGE = GRASS.target[0] - GRASS.width / 2;
const TIP_Y = GRASS.blade[1];
const WITHIN = 0.01;

function fieldItems(): Record<string, JsonObject> {
  const items: Record<string, JsonObject> = { sway: swayOperator('Sways each tip 0.3 m along +x.', 0.3), sway_mat: swayMaterial('sway') };
  [-0.6, -0.3, 0, 0.3, 0.6].forEach((x, k) => { items[`grass_${k}`] = blade(x, 'sway_mat'); });
  items[EDGE] = blade(LEFT_EDGE - 0.25, 'sway_mat');
  return items;
}

function topRowOf(ids: Ids, item: string): { y: number; x: number } | null {
  for (let row = 0; row < ids.height; row++) {
    const xs: number[] = [];
    for (let x = 0; x < ids.width; x++) if (ids.at(x, row) === item) xs.push(orthoWorld(GRASS.target, GRASS.width, GRASS.size, x, row)[0]);
    if (xs.length) return { y: orthoWorld(GRASS.target, GRASS.width, GRASS.size, 0, row)[1], x: xs.reduce((a, b) => a + b, 0) / xs.length };
  }
  return null;
}

function boundsFailures(planted?: Planted): string[] {
  const out = dir();
  const clampedItems = { sway_far: swayOperator('Asks each tip to sway 0.5 m, past its offset_max of 0.3 m.', 0.5), far_mat: swayMaterial('sway_far'), grass_far: blade(0, 'far_mat') };
  const freeItems = { sway_free: swayOperator('Writes a vertex offset with no offset_max.', 0.3, { offsetMax: null }), free_mat: swayMaterial('sway_free'), grass_free: blade(0, 'free_mat') };
  const [field, clamped, free] = runGpu(gpu(), out, [
    view3dCall({ doc: writeJson(out, 'field', grassDoc('grass-field', fieldItems())), size: GRASS.size, targets: ['ids'] }),
    view3dCall({ doc: writeJson(out, 'clamped', grassDoc('grass-clamped', clampedItems)), size: GRASS.size, targets: ['ids'] }),
    view3dCall({ doc: writeJson(out, 'free', grassDoc('grass-free', freeItems)), size: GRASS.size, targets: ['ids'] }),
  ], planted);
  const failures: string[] = [];
  const fieldFrame = only(field!, 'the field');
  const ids = readIds(out, fieldFrame, 'the field');
  if (!((ids.count.get(EDGE) ?? 0) > 0)) failures.push(`${EDGE}, whose base stands 0.25 m outside the frustum and whose tip sways 0.3 m into it, doesn't draw: the object-ID target holds none of it`);

  const clampedFrame = only(clamped!, 'the blade asked to sway 0.5 m');
  const tip = topRowOf(readIds(out, clampedFrame, 'the blade asked to sway 0.5 m'), 'grass_far');
  if (tip === null) failures.push('grass_far, asked to sway its tip 0.5 m, draws no pixel in the object-ID target');
  else {
    if (!(Math.abs(tip.y - TIP_Y) <= WITHIN)) failures.push(`grass_far's top row of pixels is ${tip.y.toFixed(3)} m up, not its tip at ${TIP_Y} m within ${WITHIN} m`);
    if (!(Math.abs(tip.x - GRASS.offsetMax) <= WITHIN)) failures.push(`grass_far's tip, its top row of pixels ${tip.y.toFixed(3)} m up, draws centred ${tip.x.toFixed(3)} m from its rest, not clamped at ${GRASS.offsetMax} m within ${WITHIN} m`);
  }
  const clampNotices = (Array.isArray(clampedFrame['notices']) ? clampedFrame['notices'] : []).filter((n) => mentions(n, 'operator.offset_clamped'));
  if (clampNotices.length === 0 || !clampNotices.some((n) => mentions(n, 'sway_far'))) failures.push(`the 0.5 m sway raises no operator.offset_clamped naming sway_far: notices ${shown(clampedFrame['notices'] ?? null)}`);

  const refused = refusalOf(free!, 'the material that writes vertex_offset with no offset_max');
  if (!mentions(refused, 'offset_max') || !mentions(refused, 'sway_free')) failures.push(`the vertex offset with no offset_max is refused without naming offset_max and sway_free: ${shown(refused)}`);
  return failures;
}

function auditFailures(): string[] {
  const out = dir();
  const document = storedScene('A blade that sways into a wall', {
    sway: swayOperator('Sways each tip 0.3 m along +x.', 0.3), sway_mat: swayMaterial('sway'), stone: matte(0.5),
    ground: box([4, 0.2, 4], [0, -0.1, 0], 'stone'),
    wall: box([0.2, 1.5, 2], [0.25, 0.75, 0], 'stone'),
    grass_sways_in: blade(0, 'sway_mat'),
    grass_inside: blade(0.25, 'sway_mat', 0.5),
  });
  const verdict = runShow(show(), auditScenario(out, document, { kind: 'geometry.audit', scope: 'scene', support: { floating: ['ground'] } }));
  const row = auditRow(verdict, `the audit of ${AUDIT_DOC}`);
  const raised = row.issues.filter((i) => i.severity === 'error' || i.severity === 'warning');
  const failures: string[] = [];
  if (row.result !== 'FAIL') failures.push(`the audit is ${row.result}, not FAIL on grass_inside, which stands in the wall at rest: ${shown(row.raw)}`);
  if (!raised.some((i) => i.code === 'geometry.overlap' && i.ids.join(',') === 'grass_inside,wall')) failures.push(`the audit reports no geometry.overlap of grass_inside and wall, so it proves nothing here: ${shown(row.raw)}`);
  for (const i of raised.filter((x) => x.ids.includes('grass_sways_in'))) failures.push(`the audit reports ${i.code} on grass_sways_in, whose tip sways into the wall only by its vertex offset: ${shown(i.raw, 600)}`);
  return failures;
}

describe(`${ID} the vertex offset grows bounds, and checks read the shape without it (blind redraft: the clamp read at the tip)`, () => {
  it(`${ID} a blade whose base is 0.25 m outside the frustum and whose tip sways in draws, 0.5 m draws its tip clamped at 0.3 m with operator.offset_clamped, no offset_max is refused at check, the geometry audit finds no interpenetration where a tip sways into a wall, and a culling that ignores offset_max fails naming the element`, () => {
    requireMetal();
    none(boundsFailures(), 'the swaying grass and its bounds');
    none(auditFailures(), 'the geometry audit reads the shape without the offset');
    failsNaming(boundsFailures('cull_ignores_offset_max'), [EDGE], '--planted cull_ignores_offset_max');
  }, TIMEOUT);
});
