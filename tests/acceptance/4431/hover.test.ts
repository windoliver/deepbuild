import { afterAll, describe, expect, it } from 'vitest';
import { HUB_PLANT, LIST_VIEW, ROWS, cleanup, debugDrive, drawnOf, hoverRun, nameOf, named, requireMacos, type Report } from '../1482/helpers.ts';

afterAll(cleanup, 60_000);
const LONG = 3_600_000;
const ROW_VIEWS_PER_FRAME = 2;
const HOVER_REDRAWS_EVERY_ROW = 'hover-redraws-every-row';

type Run = { report: Report; steps: number[] };
const runs = new Map<string, Promise<Run>>();

function hoverJourney(hub?: string): Promise<Run> {
  const key = hub ?? '';
  if (!runs.has(key)) {
    runs.set(key, (async () => {
      requireMacos();
      return hoverRun({ bin: debugDrive(), rows: ROWS, hub });
    })());
  }
  return runs.get(key)!;
}

function inList(r: Report, entity: string, list: string[]): boolean {
  const seen = new Set<string>();
  for (let p = r.entities[entity]?.parent ?? null; p !== null && !seen.has(p); p = r.entities[p]?.parent ?? null) {
    if (list.includes(p)) return true;
    seen.add(p);
  }
  return false;
}

interface Judged { claim: 'PASS' | 'FAIL' | 'INCONCLUSIVE'; findings: string[]; unjudged: string[]; rowViews: number }

function judgeRowRepaints(r: Report, steps: number[]): Judged {
  const drawn = drawnOf(r, steps);
  const list = named(r, LIST_VIEW);
  const findings: string[] = [];
  const unjudged: string[] = [];
  let rowViews = 0;
  if (!drawn.length) unjudged.push('the journey drew no frame');
  if (!list.length) unjudged.push(`no entity is named ${LIST_VIEW}, the list's view`);
  if (r.read_back !== 'tiles' || drawn.some((f) => f.tiles === null)) unjudged.push(`the read-back is ${r.read_back}, so frames that change no pixel can't be counted`);
  for (const f of drawn) {
    const rows = f.rendered.filter((e) => !list.includes(e) && inList(r, e, list));
    rowViews += rows.length;
    if (rows.length > ROW_VIEWS_PER_FRAME) findings.push(`frame ${f.frame} (step ${f.step}) repainted ${rows.length} row views: ${rows.slice(0, 4).map((e) => nameOf(r, e)).join(', ')}`);
    if (f.tiles !== null && f.tiles.changed === 0) findings.push(`frame ${f.frame} (step ${f.step}) changed no pixel; notified ${f.notified.map((e) => nameOf(r, e)).join(', ') || 'nothing named'}`);
  }
  if (drawn.length && !rowViews) unjudged.push('no frame repainted a row view, so the report shows no row view to count');
  return { claim: findings.length ? 'FAIL' : unjudged.length ? 'INCONCLUSIVE' : 'PASS', findings, unjudged, rowViews };
}

describe('AC3 moving the pointer across the 1,000-row list repaints at most 2 row views per frame with 0 unchanged-pixel frames', () => {
  it('AC3 each hover frame over the 1,000-row list repaints at most 2 row views and every frame changes pixels', async () => {
    const { report, steps } = await hoverJourney();
    const v = judgeRowRepaints(report, steps);
    console.log(`AC3 shipped: ${v.claim}; ${drawnOf(report, steps).length} frames, ${v.rowViews} row views repainted; ${v.findings.slice(0, 2).join('; ')}`);
    expect({ findings: v.findings.slice(0, 5), unjudged: v.unjudged }, 'nothing found and nothing left unjudged').toEqual({ findings: [], unjudged: [] });
    expect(v.claim).toBe('PASS');
  }, LONG);

  it('AC3 a planted hover that redraws every row view fails, naming the frame and its row view count', async () => {
    const { report, steps } = await hoverJourney(HOVER_REDRAWS_EVERY_ROW);
    const v = judgeRowRepaints(report, steps);
    console.log(`AC3 planted ${HOVER_REDRAWS_EVERY_ROW}: ${v.claim}: ${v.findings.slice(0, 2).join('; ')}`);
    expect(v.claim, 'the judge fails the planted hover').toBe('FAIL');
    expect(v.findings.some((f) => /repainted \d+ row views/.test(f)), 'a finding names a frame repainting more than 2 row views').toBe(true);
  }, LONG);

  it('AC3 the planted sidebar animating an unchanged value fails, naming its frames that change no pixel', async () => {
    const { report, steps } = await hoverJourney(HUB_PLANT.animatesUnchanged);
    const v = judgeRowRepaints(report, steps);
    console.log(`AC3 planted ${HUB_PLANT.animatesUnchanged}: ${v.claim}: ${v.findings.slice(0, 2).join('; ')}`);
    expect(v.claim, 'the judge fails the planted animation').toBe('FAIL');
    expect(v.findings.some((f) => /changed no pixel/.test(f)), 'a finding names a frame that changed no pixel').toBe(true);
  }, LONG);
});
