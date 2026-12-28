import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { Script, isObject, presented, putEvidence, runShow, scenario, show, type JsonObject } from '../549/helpers.ts';
import { storeHoldingFixture } from '../3989/helpers.ts';

export const AC3 = 'AC3 #3989.72f7887e';
const SIZE: [number, number] = [320, 180];
const MARGINS_CODE = 'ui.nine_patch_margins';
const REGION_CODE = 'out_of_range';

export interface Frame { margins: [number, number, number, number]; region?: [number, number, number, number] }

function framedDocument(id: string, asset: string, { margins: [left, top, right, bottom], region }: Frame): JsonObject {
  return {
    format: 1, id, profile: 'figure', title: 'A nine-slice frame', description: 'One nine-slice frame for the #3989 tests of deep_show.', size: [...SIZE], camera: 'cam',
    transport: { span: '1s', frame_rate: [30, 1] },
    items: {
      cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [SIZE[0] / 2, SIZE[1] / 2, 0], view_width: SIZE[0] } },
      plate: { id: 'plate', kind: 'nine_patch@1', name: 'Plate', role: 'part', order: 'a1', params: { asset, box: [0, 0, ...SIZE], margins: { left, top, right, bottom }, ...(region ? { region: [...region] } : {}) } },
    },
  };
}

export async function showEach(bin: string, temp: () => string, frames: readonly Frame[], what: string): Promise<JsonObject[]> {
  const evidence = temp();
  const flat = storeHoldingFixture(temp());
  const [name] = readdirSync(flat);
  const asset = putEvidence(evidence, readFileSync(join(flat, name!)));
  const ids = frames.map((_, k) => `01JB3989D${String(k + 1).padStart(17, '0')}`);
  const s = new Script();
  frames.forEach((frame, k) => s.add({ call: 'deep_show', session: 'sess-549', doc: ids[k]!, document: framedDocument(ids[k]!, asset, frame), include: ['issues'] }));
  return runShow(bin, scenario({ evidence, docs: ids.map((id) => ({ id })), calls: s.calls }), what);
}

const issuesCoded = (reply: JsonObject, code: string): JsonObject[] => (Array.isArray(reply['issues']) ? reply['issues'].filter(isObject).filter((i) => i['code'] === code) : []);

function refusedAt(reply: JsonObject, code: string, field: string, what: string): void {
  const found = issuesCoded(reply, code).map((i) => ({ code: i['code'], severity: i['severity'], path: i['path'] }));
  expect({ outcome: reply['outcome'], found }, `${what} is refused with one ${code} at the plate's ${field}; deep_show answered ${show(reply, 1500)}`)
    .toEqual({ outcome: 'refused', found: [{ code, severity: 'error', path: `items/plate/params/${field}` }] });
}

export const refusedForMargins = (reply: JsonObject, what: string): void => refusedAt(reply, MARGINS_CODE, 'margins', what);
export const refusedForRegion = (reply: JsonObject, what: string): void => refusedAt(reply, REGION_CODE, 'region', what);

export function presentedClean(reply: JsonObject, what: string): void {
  presented(reply, what);
  expect([...issuesCoded(reply, MARGINS_CODE), ...issuesCoded(reply, REGION_CODE)], `${what} raises neither ${MARGINS_CODE} nor ${REGION_CODE}`).toEqual([]);
}
