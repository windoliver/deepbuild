import { describe, expect, it } from 'vitest';
import { PRODUCT_ITEMS, productDoc } from './fixtures.ts';
import {
  AC, TIMEOUT, finalCall, finalOf, issuesOf, num, runFinals, shown, sub, uniformHdr, useDir, useGpu, writeJson, type JsonObject, type Planted, type Size,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const SIZE: Size = [192, 108];
const MATCH = { iou: 0.99, exposure: 0.33 };

function product(planted?: Planted): JsonObject {
  const out = dir(); const env = uniformHdr(out);
  const doc = writeJson(out, 'product', productDoc(env.sha, SIZE));
  return runFinals(gpu(), out, [finalCall(doc, { path: { samples: 64, denoise: 'oidn' }, size: SIZE, from: 0, frames: 2, match: MATCH, store: sub(out, 'store'), assets: { [env.sha]: env.path } })], planted)[0]!;
}
const matchIssues = (reply: JsonObject, what: string): JsonObject[] => issuesOf(reply, 'failed', what).filter((i) => i['check'] === 'final.match');

describe(`${AC[3]} final.match holds a final to its real-time frames`, () => {
  it(`${AC[3]} the true final of the product fixture passes, every kept item's IoU at least 0.99 and every frame within 0.33 EV`, () => {
    const receipt = finalOf(product(), 'the true final');
    const frames = new Set(receipt.match.map((m) => m['frame']));
    expect([...frames].sort(), 'final.match read both frames').toEqual([0, 1]);
    for (const m of receipt.match) {
      expect(num(m['iou'], `final.match ${shown(m)}: iou`), `final.match ${shown(m)}`).toBeGreaterThanOrEqual(0.99);
      expect(Math.abs(num(m['ev'], `final.match ${shown(m)}: ev`)), `final.match ${shown(m)}`).toBeLessThanOrEqual(0.33);
    }
    const items = new Set(receipt.match.map((m) => m['item']));
    for (const id of PRODUCT_ITEMS) expect(items.has(id), `final.match read the kept item ${id}: ${shown(receipt.match, 2000)}`).toBe(true);
  }, TIMEOUT);

  it(`${AC[3]} planted final_camera_off_2deg fails final.match, naming the kept item and its IoU`, () => {
    const issues = matchIssues(product('final_camera_off_2deg'), 'a final whose camera is 2° off');
    const named = issues.filter((i) => typeof i['item'] === 'string' && (PRODUCT_ITEMS as readonly string[]).includes(i['item']) && typeof i['iou'] === 'number' && i['iou'] < 0.99 && typeof i['frame'] === 'number');
    expect(named.length, `final.match names a kept item, its frame and its IoU under 0.99: ${shown(issues, 2000)}`).toBeGreaterThan(0);
  }, TIMEOUT);

  it(`${AC[3]} planted final_light_1ev_bright fails final.match, naming the difference of about 1 EV`, () => {
    const issues = matchIssues(product('final_light_1ev_bright'), 'a final whose light is 1 EV bright');
    const named = issues.filter((i) => typeof i['ev'] === 'number' && Math.abs(i['ev'] - 1) <= 0.2 && typeof i['frame'] === 'number');
    expect(named.length, `final.match names the frame and a difference of 1 EV: ${shown(issues, 2000)}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
