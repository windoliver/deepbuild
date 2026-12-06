import { describe, it } from 'vitest';
import {
  AC, AUDIT_DOC, GRASS, TIMEOUT, auditRow, auditScenario, blade, box, failsNaming, grassDoc, matte, mentions, none, only, orthoPixel, orthoWorld, readIds,
  refusalOf, requireMetal, runGpu, runShow, shown, storedScene, swayMaterial, swayOperator, useDir, useGpu, useShow, view3dCall, writeJson,
  type JsonObject, type Planted,
} from './helpers.ts';

const ID = AC[3];
const gpu = useGpu();
const show = useShow();
const dir = useDir();
const EDGE = 'grass_edge';
const LEFT_EDGE = GRASS.target[0] - GRASS.width / 2;
const FAR_ROW_Y = 0.95;

function fieldItems(): Record<string, JsonObject> {
  const items: Record<string, JsonObject> = { sway: swayOperator('Sways each tip 0.3 m along +x.', 0.3), sway_mat: swayMaterial('sway') };
  [-0.6, -0.3, 0, 0.3, 0.6].forEach((x, k) => { items[`grass_${k}`] = blade(x, 'sway_mat'); });
  items[EDGE] = blade(LEFT_EDGE - 0.25, 'sway_mat');
  return items;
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
  const farIds = readIds(out, clampedFrame, 'the blade asked to sway 0.5 m');
  const row = Math.floor(orthoPixel(GRASS.target, GRASS.width, GRASS.size, [0, FAR_ROW_Y])[1]);
  const xs: number[] = [];
  for (let x = 0; x < GRASS.size[0]; x++) if (farIds.at(x, row) === 'grass_far') xs.push(orthoWorld(GRASS.target, GRASS.width, GRASS.size, x, row)[0]);
  const drawnAt = xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : Number.NaN;
  if (!(Math.abs(drawnAt - GRASS.offsetMax) <= 0.01)) failures.push(`grass_far at ${FAR_ROW_Y} m up draws centred ${Number.isNaN(drawnAt) ? 'nowhere' : `${drawnAt.toFixed(3)} m`} from its rest, not clamped at ${GRASS.offsetMax} m within 0.01 m`);
  const clampNotices = (Array.isArray(clampedFrame['notices']) ? clampedFrame['notices'] : []).filter((n) => mentions(n, 'operator.offset_clamped'));
  if (clampNotices.length === 0 || !clampNotices.some((n) => mentions(n, 'sway_far'))) failures.push(`the 0.5 m sway raises no operator.offset_clamped naming sway_far: notices ${shown(clampedFrame['notices'] ?? null)}`);

  const refused = refusalOf(free!, 'the material that writes vertex_offset with no offset_max');
  if (!mentions(refused, 'offset_max') || !mentions(refused, 'sway_free')) failures.push(`the vertex offset with no offset_max is refused without naming offset_max and sway_free: ${shown(refused)}`);
  return failures;
}

const PICK = { tip: 0.2, width: 0.1, hole: [0.1, 0.3] as [number, number], pickHeight: 0.9, holeY: 0.2 };
function pickFailures(planted?: Planted): string[] {
  const out = dir();
  const items = {
    sway_pick: swayOperator('Sways the tip 0.2 m along +x, and cuts a hole from 0.1 m to 0.3 m up.', PICK.tip, { hole: PICK.hole }), pick_mat: swayMaterial('sway_pick'),
    grass_pick: blade(0, 'pick_mat', 0, [PICK.width, 1, 0.04]),
  };
  const px = (x: number, y: number): [number, number] => {
    const [a, b] = orthoPixel(GRASS.target, GRASS.width, GRASS.size, [x, y]);
    return [Math.floor(a) + 0.5, Math.floor(b) + 0.5];
  };
  const clicks = [
    { name: 'the tip swayed 0.2 m from rest', at: px(PICK.tip * PICK.pickHeight, PICK.pickHeight), want: 'grass_pick' },
    { name: 'the rest position the tip left', at: px(0, PICK.pickHeight), want: 'backdrop' },
    { name: 'the hole its discard_if cuts', at: px(PICK.tip * PICK.holeY, PICK.holeY), want: 'backdrop' },
  ];
  const [reply] = runGpu(gpu(), out, [
    view3dCall({ doc: writeJson(out, 'picks', grassDoc('grass-picks', items)), size: GRASS.size, targets: ['ids'], clicks: clicks.map((c) => ({ frame: 0, at: c.at })), hit: { margin: 0 } }),
  ], planted);
  const frame = only(reply!, 'the blade clicked');
  const answers = Array.isArray(frame['clicks']) ? frame['clicks'] : [];
  return clicks.flatMap((c, k) => {
    const got = (answers[k] as JsonObject | undefined)?.['pick'];
    return got === c.want ? [] : [`a click on ${c.name}, pixel (${Math.floor(c.at[0])}, ${Math.floor(c.at[1])}), picks ${shown(got ?? null)}, not ${c.want}`];
  });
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

describe(`${ID} the vertex offset grows bounds and picks, and checks read the shape without it`, () => {
  it(`${ID} a blade whose base is 0.25 m outside the frustum and whose tip sways in draws, 0.5 m draws clamped at 0.3 m with operator.offset_clamped, no offset_max is refused at check, the geometry audit finds no interpenetration where a tip sways into a wall, and a culling that ignores offset_max fails naming the element`, () => {
    requireMetal();
    none(boundsFailures(), 'the swaying grass and its bounds');
    none(auditFailures(), 'the geometry audit reads the shape without the offset');
    failsNaming(boundsFailures('cull_ignores_offset_max'), [EDGE], '--planted cull_ignores_offset_max');
  }, TIMEOUT);

  it(`${ID} a click on a tip swayed 0.2 m picks that blade, a click on the rest position it left and one through its discard_if hole pick what is behind, and an object-ID pass drawn without the offset fails naming the pixel`, () => {
    requireMetal();
    none(pickFailures(), 'the picks');
    failsNaming(pickFailures('ids_without_offset'), ['pixel (200, 70)'], '--planted ids_without_offset');
  }, TIMEOUT);
});
