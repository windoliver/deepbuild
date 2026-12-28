import { describe, expect, it } from 'vitest';
import {
  AC, CROWD, CROWD_CAMERA, TIMEOUT, asFile, crowdAt, failsNaming, frameOf, logicItem, none, poseWrite, posed, readAll, refusal, requireMetal, sceneDoc, shown,
  storedAt, tableProgram, useBin, useDir, view3d, writeDoc, type JsonObject, type JsonValue, type Planted, type Reading, type Table,
} from './helpers.ts';
import { BONES, characterGlb, walkPose } from './rig.ts';

const CHANGE_STEP = 20;
const MOVER = 3;
const oneSliceTable = (): Table => ({
  name: 'crowd', slices: CROWD.length, rows: Array.from({ length: 16 }, (_, r) => walkPose(r)),
  schedule: Array.from({ length: CHANGE_STEP + 2 }, (_, k) => CROWD.map((_, c) => (c === MOVER && k >= CHANGE_STEP ? 11 : c))),
});

function uploadFailures(r: Reading, what: string): string[] {
  const out = refusal(r, what);
  const f = frameOf(r, CHANGE_STEP, what);
  if (typeof f === 'string') return [...out, f];
  const written = f.raw['palette_uploads'];
  if (!Array.isArray(written)) return [...out, `${what}: frame ${CHANGE_STEP} reports no palette_uploads list (counts): ${shown(f.raw as JsonValue).slice(0, 400)}`];
  const items = written.map(String);
  if (items.length !== 1 || items[0] !== CROWD[MOVER]) out.push(`${what}: frame ${CHANGE_STEP}, whose step changes ${CROWD[MOVER]}'s slice alone, writes ${items.length} palettes (${items.join(', ')}), not one: ${CROWD[MOVER]}'s`);
  return out;
}

describe(`${AC[6]} a step that changes one character's slice`, () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  const run = (planted?: Planted): Reading => {
    const out = dir();
    const program = tableProgram(oneSliceTable());
    const rig = asFile(out, characterGlb());
    const prog = asFile(out, program.bytes);
    const characters: Record<string, JsonObject> = Object.fromEntries(CROWD.map((id, c) => [id, posed(rig.sha, 'crowd.pose', c * BONES.length, crowdAt(c))]));
    const doc = writeDoc(out, sceneDoc({
      id: 'one-slice-284', title: 'Eight characters, one of whose slices changes at step 20', fps: 60, span: '1s', rig: rig.sha, camera: CROWD_CAMERA,
      items: { crowd: logicItem(program, 60, poseWrite(CROWD.length * BONES.length)), ...characters },
    }));
    const [reading] = readAll(gpu(), out, [view3d({ doc, files: [rig, prog], fps: 60, frames: CHANGE_STEP + 2, counts: true })], planted);
    return reading!;
  };

  it(`${AC[6]} uploads one palette, counted over the frame's buffer writes`, () => {
    requireMetal();
    const t = oneSliceTable();
    const changed = CROWD.filter((_, c) => JSON.stringify(storedAt(t, CHANGE_STEP - 1, c)) !== JSON.stringify(storedAt(t, CHANGE_STEP, c)));
    expect(changed, 'the fixture: step 20 changes c3\'s slice alone').toEqual([CROWD[MOVER]]);
    none(uploadFailures(run(), 'the one slice'), 'the palettes step 20 writes');
  }, TIMEOUT);

  it(`${AC[6]} a planted column that uploads all eight fails on the count`, () => {
    requireMetal();
    failsNaming(uploadFailures(run('palette_uploads_every_item'), 'palette_uploads_every_item'), ['writes 8 palettes'], 'palette_uploads_every_item');
  }, TIMEOUT);
});
