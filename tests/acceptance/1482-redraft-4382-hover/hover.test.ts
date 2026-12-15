import { afterAll, describe, expect, it } from 'vitest';
import {
  DRIVE_PLANT, HOVERS, LIST_VIEW, cleanup, countsOnly, debugDrive, drawnOf, framesOf, hoverRun, judgeHover, nameOf, named,
  requireMacos, rootNamedProblems, type Report,
} from '../1482/helpers.ts';

afterAll(cleanup, 60_000);
const LONG = 3_600_000;

type Run = { report: Report; steps: number[] };
const runs = new Map<string, Promise<Run>>();
function hoverOnce(plant?: string): Promise<Run> {
  const key = plant ?? '';
  if (!runs.has(key)) {
    runs.set(key, (async () => {
      requireMacos();
      return hoverRun({ bin: debugDrive(), plant, launch: {} });
    })());
  }
  return runs.get(key)!;
}
const rootName = (r: Report): string => nameOf(r, r.root);

function inList(r: Report, e: string, list: string[]): boolean {
  const seen: string[] = [];
  for (let p = r.entities[e]?.parent ?? null; p !== null && !seen.includes(p); p = r.entities[p]?.parent ?? null) {
    if (list.includes(p)) return true;
    seen.push(p);
  }
  return false;
}

function beyondTwoRows(r: Report, steps: number[]): string[] {
  const list = named(r, LIST_VIEW);
  if (!list.length) return [`no entity is named ${LIST_VIEW}, the list's view`];
  return steps.flatMap((step) => {
    const rendered = [...new Set(drawnOf(r, [step]).flatMap((f) => f.rendered))];
    const said = rendered.map((e) => nameOf(r, e)).join(', ');
    const out: string[] = [];
    if (rendered.length !== 2) out.push(`step ${step} repainted ${rendered.length} views, not the row left and the row entered: ${said}`);
    for (const e of rendered) if (!inList(r, e, list)) out.push(`step ${step} repainted ${nameOf(r, e)}, which is no row inside ${LIST_VIEW}`);
    return out;
  });
}

describe('#1482 AC5 on a hover that repaints only the row left and the row entered (#4382 criterion 3)', () => {
  it('AC5 on the shipped app each pointer move repaints only the row left and the row entered, and each drawn frame names the view whose notify drew it', async () => {
    const { report, steps } = await hoverOnce();
    expect(steps.length, 'the journey hovers 200 rows').toBe(HOVERS);
    const unnamed = drawnOf(report, steps)
      .filter((f) => !f.refreshed && !f.notified.some((e) => report.entities[e]?.view))
      .map((f) => `frame ${f.frame} (step ${f.step}) notified ${JSON.stringify(f.notified.map((e) => nameOf(report, e)))}`);
    expect(unnamed.slice(0, 5), 'every drawn frame names the view whose notify drew it').toEqual([]);
    const beyond = beyondTwoRows(report, steps);
    console.log(`AC5 clean hover: ${new Set(beyond.map((p) => p.split(' ')[1])).size} of ${steps.length} moves repaint beyond two rows; first: ${beyond.slice(0, 2).join('; ')}`);
    expect(beyond.slice(0, 5), 'each move repaints two row views inside the list and nothing else').toEqual([]);
    expect(judgeHover(report, steps).findings.slice(0, 5), 'no view outside the list is notified and the window never refreshes').toEqual([]);
  }, LONG);

  it('AC5 a reader that only counts repainted views tells the root-notify plant apart by a count alone, naming no view, so it fails AC5\'s test where the judge names the root view', async () => {
    const clean = await hoverOnce();
    const planted = await hoverOnce(DRIVE_PLANT.notifiesRootPerMove);
    expect(planted.steps.filter((s) => !framesOf(planted.report, [s]).some((f) => f.notified.includes(planted.report.root))), 'every pointer move notified the root').toEqual([]);
    const root = rootName(planted.report);
    const judged = judgeHover(planted.report, planted.steps);
    expect(rootNamedProblems(judged, root), 'the judge fails the planted run, naming the root view it notified').toEqual([]);
    const wrong = countsOnly(planted.report, planted.steps, clean.report, clean.steps);
    console.log(`AC5 the counting reader on the planted run: ${wrong.claim}: ${wrong.findings.slice(0, 2).join('; ')}`);
    const views = [...new Set(Object.values(planted.report.entities).filter((e) => e.view).map((e) => e.name))];
    expect(wrong.findings.filter((f) => views.some((v) => f.includes(v))), 'the counting reader\'s findings are counts, naming no view').toEqual([]);
    expect(rootNamedProblems(wrong, root).length, 'so the counting reader fails what AC5 asks of a reader').toBeGreaterThan(0);
  }, LONG);
});
