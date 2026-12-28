import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, arr, bakeCall, bakeOf, bins, courseOf, determinismCall, exampleOf, fixtureOf, fixturePasses, guideOf, none, obj, onMac, pieceOf,
  prebuild, rateOf, runFixtures, sha256, show, stepOfEntry, verdictOf, webDeterminism, withProgram, type Bake, type JsonValue,
} from './helpers.ts';

prebuild(() => { bins(); });

const PLANTED = 'example_controller_climbs_unopened';
const OPENS = 300;
const STEP_TOP_MM = 350;
const LEDGE_TOP_MM = 1000;
const WALL_TOP_MM = 3000;
const WALL_FACE_MM = 13000;
const NEAR_MM = 20;

interface Row { k: number; x: number; y: number; state: number; open: number }
const rowsOf = (b: Bake): Row[] => b.steps.map((s) => ({
  k: s.step,
  x: Number(s.arrays['controller.feet']?.[0]),
  y: Number(s.arrays['controller.feet']?.[1]),
  state: Number(s.arrays['controller.state']?.[0]),
  open: Number(s.arrays['controller.open']?.[0]),
}));

function courseProblems(b: Bake, track: JsonValue[], rate: number): string[] {
  const out: string[] = [];
  const rows = rowsOf(b);
  const jumps = track.filter((e) => obj(e, 'a track entry')['control'] === 'jump').map((e) => stepOfEntry(e, rate));
  const firstJump = Math.min(Infinity, ...jumps);
  const onStep = rows.find((r) => r.state === 0 && r.x > 2000 && r.x < 4000 && Math.abs(r.y - STEP_TOP_MM) <= NEAR_MM);
  if (!onStep) out.push('it never stands on the 0.35 m step: no step on the ground with its feet 350 mm up between x 2,000 and 4,000 mm');
  else if (onStep.k >= firstJump) out.push(`it first stands on the 0.35 m step at step ${onStep.k}, after a jump pressed at step ${firstJump}, so it didn't step up with no jump`);
  const onLedge = rows.find((r) => r.state === 0 && r.x > 7000 && r.x < 10000 && Math.abs(r.y - LEDGE_TOP_MM) <= NEAR_MM);
  if (!onLedge) out.push('it never stands on the 1 m ledge: no step on the ground with its feet 1,000 mm up between x 7,000 and 10,000 mm');
  const early = rows.find((r) => r.k < OPENS && r.y >= WALL_TOP_MM - NEAR_MM);
  if (early) out.push(`its feet reach the wall's top, ${early.y} mm up, at step ${early.k}, before step ${OPENS}, when its rules open the wall`);
  const climbing = rows.find((r) => r.k < OPENS && r.state === 2);
  if (climbing) out.push(`it climbs (state 2) at step ${climbing.k}, before step ${OPENS}`);
  if (!rows.some((r) => r.k < OPENS && r.x >= WALL_FACE_MM - 500 && r.y < LEDGE_TOP_MM / 2)) out.push(`its feet never reach the wall's face on the floor (x 12,500 mm or more) before step ${OPENS}, so the run can't show the wall held shut`);
  const open = rows.find((r) => r.open !== (r.k >= OPENS ? 1 : 0));
  if (open) out.push(`open reads ${open.open} at step ${open.k}; its rules open the wall at step ${OPENS}`);
  if (!rows.some((r) => r.k >= OPENS && r.y >= WALL_TOP_MM - NEAR_MM)) out.push(`its feet never reach the wall's top, 3,000 mm up, from step ${OPENS} on`);
  return out;
}

describe(`${AC[1]} the arena controller on its course: a 0.35 m step, a 1 m ledge and a 3 m wall its rules open at step 300`, () => {
  it(`${AC[1]} the arena controller climbs the step, jumps the ledge and climbs the wall only from step 300, its fixtures pass, and logic.determinism passes on this Mac and in the web player`, async () => {
    const ex = exampleOf('controller');
    const text = guideOf();
    const course = courseOf(text);
    expect(ex.program.sha, 'the served source assembles to the program the controller names').toBe(ex.params['program']);
    expect(arr(ex.params['assets'], 'the controller\'s assets'), 'the controller\'s one data asset is the course\'s static.shapes@1 asset').toEqual([sha256(course.shapes)]);
    const [courseFixture, feelFixture] = [fixtureOf(text, 'arena_controller_course'), fixtureOf(text, 'arena_controller_feel')];
    const runs = runFixtures([courseFixture, feelFixture].map((f) => ({ fixture: f.raw, assets: [ex.program.bytes, course.shapes] })), 'AC1');
    none([...fixturePasses(runs[0]!, 'arena_controller_course'), ...fixturePasses(runs[1]!, 'arena_controller_feel')], 'the arena controller\'s fixtures pass');
    const rate = rateOf(ex.params);
    const piece = pieceOf(ex, { id: 'controller', assets: [course.shapes] });
    const span = courseFixture.steps / rate;
    const [baked, det] = onMac([
      bakeCall(piece, { steps: courseFixture.steps, track: courseFixture.track as never }),
      determinismCall(piece, courseFixture.track, courseFixture.steps, [Math.round(span * 4 / 3) / 4, Math.round(span * 8 / 3) / 4]),
    ]);
    const b = bakeOf(baked!, 'the arena controller\'s bake on its course track');
    expect(b.traps, 'the arena controller doesn\'t trap').toEqual([]);
    none(courseProblems(b, courseFixture.track, rate), 'the arena controller on its course');
    const same = verdictOf(det!, 'logic.determinism of the arena controller on this Mac');
    expect([same.verdict, same.failures], 'logic.determinism passes the arena controller on the same machine').toEqual(['PASS', []]);
    const web = await webDeterminism(ex.document, piece, 'controller', courseFixture.track, courseFixture.steps, [ex.program.bytes, course.shapes], 'AC1 the web player');
    expect([web.verdict, web.failures], `logic.determinism passes the arena controller in the web player: ${show(web.failures, 900)}`).toEqual(['PASS', []]);
  }, TIMEOUT);

  it(`${AC[1]} ${PLANTED}'s controller reaches the wall's top before step 300 and fails arena_controller_course, naming the array and the step`, () => {
    const ex = exampleOf('controller', PLANTED);
    const text = guideOf();
    const course = courseOf(text);
    const fixture = fixtureOf(text, 'arena_controller_course');
    expect(ex.program.sha, 'the planted source is another program than the one the document names').not.toBe(ex.params['program']);
    const piece = pieceOf(ex, { id: 'controller', assets: [course.shapes] });
    const [baked] = onMac([bakeCall(piece, { steps: fixture.steps, track: fixture.track as never })]);
    const problems = courseProblems(bakeOf(baked!, `${PLANTED}'s bake`), fixture.track, rateOf(ex.params));
    expect(problems.some((p) => p.includes('reach the wall\'s top') && p.includes(`before step ${OPENS}`)), `${PLANTED} reaches the wall's top before step ${OPENS}: ${problems.join('; ')}`).toBe(true);
    const [run] = runFixtures([{ fixture: withProgram(fixture, ex.program), assets: [ex.program.bytes, course.shapes] }], `AC1 ${PLANTED}`);
    expect(run!.verdict, `arena_controller_course fails ${PLANTED}: ${show(run!.raw, 900)}`).toBe('FAIL');
    const first = run!.failures[0] ?? {};
    expect([first['rule'], first['fixture'], typeof first['array'], typeof first['step']], `the first failure names the fixture, the array and the step: ${show(first)}`).toEqual(['fixture', 'arena_controller_course', 'string', 'number']);
    expect(String(first['array']).length, 'the failure names an array').toBeGreaterThan(0);
  }, TIMEOUT);
});
