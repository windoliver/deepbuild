import { readFileSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import { AC, blocked, FIGURE, HEADER, NEEDS_YOU, atBigFailures, caught, cleanup, launched, MINUTES, toStep, type Drive } from './helpers.ts';

afterAll(cleanup, 60_000);

const figure = JSON.parse(readFileSync(FIGURE, 'utf8')) as { items: Record<string, { kind: string }> };
const DRAWN = Object.entries(figure.items).filter(([, item]) => item.kind !== 'camera@1').map(([id]) => id);

interface Crop { sha256?: string; w?: number; h?: number; error?: string }
async function documentPixels(drive: Drive): Promise<Record<string, Crop>> {
  const out: Record<string, Crop> = {};
  for (const item of DRAWN) {
    const r = await drive.call({ call: 'screenshot', screenshot: { target: 'locator', locator: { item } } });
    if (r.error?.code === 'blocked') blocked(`the replica takes no picture: ${String(r.error?.message)}`);
    out[item] = r.ok ? { sha256: String(r.sha256), w: Number(r.w), h: Number(r.h) } : { error: String(r.error?.code ?? r.error?.message ?? 'no crop') };
  }
  return out;
}

function pixelFailures(at100: Record<string, Crop>, at150: Record<string, Crop>): string[] {
  const failures: string[] = [];
  if (!DRAWN.some((item) => at100[item]?.sha256)) failures.push(`no item of the document is drawn at 100% to compare: ${JSON.stringify(at100)}`);
  for (const item of DRAWN) {
    const [a, b] = [at100[item]!, at150[item]!];
    if (a.error && b.error) continue;
    if (a.sha256 !== b.sha256) failures.push(`the document's item ${item} draws other pixels at 150%: ${a.w}×${a.h} px ${a.sha256 ?? a.error} at 100%, ${b.w}×${b.h} px ${b.sha256 ?? b.error} at 150%`);
  }
  return failures;
}

async function canvasAtBoth(plant?: string): Promise<{ chrome: string[]; pixels: string[] }> {
  const drive = await launched({ center: NEEDS_YOU, plant });
  try {
    await drive.must({ call: 'open', open: { address: `session/${HEADER}` } });
    await drive.must({ call: 'show', show: { session: HEADER, document: figure } });
    await drive.wait(1000);
    await toStep(drive, 0);
    await drive.wait(500);
    const at100 = await documentPixels(drive);
    const big = await toStep(drive, 3);
    await drive.wait(500);
    const at150 = await documentPixels(drive);
    return { chrome: atBigFailures(`the session page under "${HEADER}"'s canvas`, big), pixels: pixelFailures(at100, at150) };
  } finally {
    await drive.stop();
  }
}

describe('#1651 the scale leaves canvas documents alone', () => {
  it(`${AC.canvas}: a canvas panel's document pixels are byte-equal at 100% and 150%`, async () => {
    const clean = await canvasAtBoth();
    expect.soft(clean.chrome, 'the chrome around the canvas is at 150%, so the comparison means something').toEqual([]);
    expect.soft(clean.pixels, 'each item of the shown document, cropped at its drawn box, at 100% and 150%').toEqual([]);
    const planted = await canvasAtBoth('canvas-zooms-with-scale');
    expect(caught(planted.pixels, 'draws other pixels at 150%'), `the planted canvas that zooms with the app scale wasn't caught: ${JSON.stringify(planted)}`).toBe(true);
  }, 30 * MINUTES);
});
