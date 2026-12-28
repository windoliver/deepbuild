import { beforeAll, describe, expect, it } from 'vitest';
import { FOOT, PACKED, SURVEY, packedPcd, surveyLas } from './fixtures.ts';
import { leavesOf, type V3 } from './formula.ts';
import { readPayload } from './glb.ts';
import { TIMEOUT, none } from './helpers.ts';
import { builtTree, lacksTool, openWorld, plantTool, platform, runJob, storedBytes, toolOf, writeInput, type Built, type JobPlant, type JobRun, type World } from './world.ts';

let w: World;
let tool = '';
let opened = 'not opened';
beforeAll(async () => {
  try {
    w = await openWorld();
    tool = await toolOf(w, 'chunks.build', /./);
    opened = '';
  } catch (e) { opened = (e as Error).message; }
}, TIMEOUT);
const ready = (): void => { expect(opened, 'the hub lists chunks.build').toBe(''); };

interface Point { at: V3; color: [number, number, number] | null }
function pointsOf(built: Built): Point[] {
  const out: Point[] = [];
  for (const leaf of leavesOf(built.tree)) {
    if (leaf.payload === null) continue;
    const payload = readPayload(storedBytes(w, leaf.payload, `chunk ${leaf.id}'s payload`), `chunk ${leaf.id}'s payload`);
    for (let row = 0; row < payload.count; row++) {
      const at = [0, 1, 2].map((axis) => built.tree.origin[axis]! + payload.positions[row * 3 + axis]!) as V3;
      out.push({ at, color: payload.colors ? [payload.colors[row * 3]!, payload.colors[row * 3 + 1]!, payload.colors[row * 3 + 2]!] : null });
    }
  }
  return out;
}
async function build(name: string, bytes: Buffer, plant?: JobPlant): Promise<JobRun> {
  return runJob(w, 'chunks.build', plant ? await plantTool(w, 'chunks.build', tool, plant) : tool, { source: 'points' }, [{ name: 'points', path: writeInput(w, name, bytes) }]);
}

const MM = 0.001;
function surveyFailures(points: Point[]): string[] {
  if (points.length !== SURVEY.points) return [`the tree holds ${points.length} points, not ${SURVEY.points}`];
  const first = points[0]!.at;
  const spread = [0, 1, 2].map((axis) => Math.max(...points.map((p) => p.at[axis]!)) - Math.min(...points.map((p) => p.at[axis]!)));
  const east = spread.indexOf(Math.max(...spread));
  const rest = [0, 1, 2].filter((axis) => axis !== east);
  const north = Math.abs(first[rest[0]!]!) > Math.abs(first[rest[1]!]!) ? rest[0]! : rest[1]!;
  const up = rest.find((axis) => axis !== north)!;
  const sorted = [...points].sort((a, b) => a.at[east]! - b.at[east]!);
  const span = sorted[SURVEY.points - 1]!.at[east]! - sorted[0]!.at[east]!;
  const failures: string[] = [];
  if (Math.abs(span - SURVEY.endToEnd) > MM) failures.push(`the points stand ${span.toFixed(7)} m end to end, not 0.3048006 m: the file's unit, the US survey foot of 1,200 ÷ 3,937 m, isn't what placed them`);
  sorted.forEach((point, i) => {
    const want = (SURVEY.easting + i * SURVEY.apart) * FOOT;
    const off = Math.max(Math.abs(point.at[east]! - want), Math.abs(Math.abs(point.at[north]!) - SURVEY.northing * FOOT), Math.abs(point.at[up]!));
    if (!(off <= MM)) failures.push(`point ${i} stands ${off.toFixed(4)} m from its position, easting ${want.toFixed(4)} m and northing 4,200,000 m: tree origin plus row gives [${point.at.map((v) => v.toFixed(4)).join(', ')}]`);
  });
  return failures;
}
function packedFailures(points: Point[]): string[] {
  const point = points.find((p) => Math.hypot(p.at[0] - PACKED.at[0], p.at[1] - PACKED.at[1], p.at[2] - PACKED.at[2]) < MM);
  if (!point) return [`point ${PACKED.point} at [${PACKED.at.join(', ')}] isn't in the tree, which holds ${points.length} points`];
  return JSON.stringify(point.color) === JSON.stringify(PACKED.color) ? [] : [`point ${PACKED.point}, whose packed rgb holds the bits 0x00FF8000, has color (${String(point.color)}), not (255, 128, 0)`];
}
function plantedFails(run: JobRun, check: (points: Point[]) => string[], naming: RegExp, what: string): void {
  const failures = run.status === 'failed' ? [`the job failed its own check ${run.check}: ${run.reason}`] : check(pointsOf(builtTree(w, run, what)));
  expect(failures.length, `${what} fails the check, but the check found nothing wrong`).toBeGreaterThan(0);
  expect(failures.some((f) => naming.test(f)), `${what}: a failure matches ${String(naming)}; the failures were:\n  ${failures.slice(0, 20).join('\n  ')}`).toBe(true);
}

describe('#199.9273c52e LAS in US survey feet and PCD packed rgb', () => {
  it('#199.9273c52e the survey constants agree: 1,968,500 ft and 13,779,500 ft at 1,200 ÷ 3,937 m a foot are 600,000 m and 4,200,000 m, and 100 steps of 0.01 ft are 0.3048006 m, and the LAS fixture builds a tree whose 101 points stand within 1 mm of those positions relative to its origin', async (ctx) => {
    ready();
    expect([SURVEY.easting * FOOT, SURVEY.northing * FOOT].map((v) => Number(v.toFixed(6)))).toEqual([SURVEY.eastingM, SURVEY.northingM]);
    expect(Number(((SURVEY.points - 1) * SURVEY.apart * FOOT).toFixed(7))).toBe(SURVEY.endToEnd);
    const run = await build('survey.las', surveyLas());
    if (lacksTool(run)) return ctx.skip(`${platform()} has no pinned PDAL to read LAS with: the job is held on its unblock ask ${String(run.ask)}; nothing here counts as a pass`);
    none(surveyFailures(pointsOf(builtTree(w, run, 'chunks.build of the LAS fixture'))), 'the LAS fixture\'s points');
  }, TIMEOUT);

  it('#199.9273c52e the planted build that reads feet as metres puts the points 1 m end to end and fails, naming the unit', async (ctx) => {
    ready();
    const run = await build('survey-feet.las', surveyLas(), 'feet_as_metres');
    if (lacksTool(run)) return ctx.skip(`${platform()} has no pinned PDAL to read LAS with: the planted build is held on its unblock ask ${String(run.ask)}; nothing here counts as a pass`);
    plantedFails(run, surveyFailures, /US survey f(?:oo|ee)t|ftUS/i, 'the build that reads feet as metres');
  }, TIMEOUT);

  it('#199.9273c52e the planted build that writes absolute positions in f32 snaps the points to 0.0625 m steps at an easting of 600,000 m and fails, naming a point', async (ctx) => {
    ready();
    expect(Math.fround(SURVEY.eastingM + 0.05) - SURVEY.eastingM, 'f32 at 600,000 m steps by 0.0625 m').toBe(0.0625);
    const run = await build('survey-f32.las', surveyLas(), 'absolute_f32');
    if (lacksTool(run)) return ctx.skip(`${platform()} has no pinned PDAL to read LAS with: the planted build is held on its unblock ask ${String(run.ask)}; nothing here counts as a pass`);
    plantedFails(run, surveyFailures, /point \d+/i, 'the build that writes absolute f32 positions');
  }, TIMEOUT);

  it('#199.9273c52e a PCD point whose packed rgb holds the bits 0x00FF8000 builds with color (255, 128, 0)', async () => {
    ready();
    none(packedFailures(pointsOf(builtTree(w, await build('packed.pcd', packedPcd()), 'chunks.build of the PCD fixture'))), 'the PCD fixture\'s packed color');
  }, TIMEOUT);

  it('#199.9273c52e the planted reader that takes the packed field\'s float value fails, naming the point', async () => {
    ready();
    plantedFails(await build('packed-float.pcd', packedPcd(), 'pcd_rgb_as_float'), packedFailures, /point \d+/i, 'the build that reads packed rgb as a number');
  }, TIMEOUT);
});
