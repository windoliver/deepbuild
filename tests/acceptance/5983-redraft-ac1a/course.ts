import { obj, type JsonObject } from '../190/helpers.ts';
import { piece, type ItemSpec } from '../416/interfaces/helpers.ts';
import { moduleOf, packOf, readOffset, sideLib, writeOffsets } from '../939/helpers.ts';
import { CONTROLS, GAP_COURSE, HALF, HERO, PAD, RATE, RUNS, SEED, SPAN, bytesOf, goalsOf, jumper, sideIface } from '../1069/fixtures.ts';
import { courseProgram, courseWrites } from '../1069/programs.ts';
import { lockPlay, playtestSpec, type Obj } from '../6001/stage.ts';

export const TAG = '#5983.e2fb74e3';
export const PLANT = 'side-self-takes-any-number';
export const SELF_NAME = 'units.self';
export const SELF_PATH = `${HERO}.self`;
const REGIONS = Object.keys(GAP_COURSE.regions);
const BYTES_A_UNIT: Record<string, number> = { pos: 16, facing: 4, alive: 4, side: 4, hp: 4 };

export type SelfArray = { type: 'f64' } | { type: 'i32'; count: 2 };
type Writes = Record<string, { type: string; count?: number }>;

function heroPiece(writes: Writes, runner: 0 | 1): JsonObject {
  const lib = sideLib();
  const offsets = Object.fromEntries(Object.entries(writeOffsets(writes, [PAD])).map(([name, at]) => [name, at + runner * (BYTES_A_UNIT[name] ?? 0)]));
  const program = courseProgram(offsets, moduleOf(lib), {
    rate: RATE, form: GAP_COURSE.form, start: GAP_COURSE.start, half: HALF, regions: GAP_COURSE.regions, pos: 'vec2', pad: readOffset(writes, PAD), listFrom: 0, jumps: true,
  });
  const item = { program, writes: writes as never, stepRate: RATE, assets: [bytesOf(GAP_COURSE)], links: [lib] } as ItemSpec;
  const p = piece(SEED, { [HERO]: item }, [packOf(lib)]);
  p['controls'] = CONTROLS;
  p['class'] = 'figure';
  obj(obj(obj(p['items'], 'items')[HERO], HERO)['params'], 'params')['reads'] = [PAD];
  return p;
}

export const pieceWithSelfArray = (self: SelfArray): JsonObject => heroPiece({ ...courseWrites(REGIONS, 'vec2'), self }, 0);
export const pieceWhoseSecondUnitRuns = (): JsonObject =>
  heroPiece(Object.fromEntries(Object.entries(courseWrites(REGIONS, 'vec2')).map(([name, w]) => [name, name in BYTES_A_UNIT ? { ...w, count: 2 } : w])), 1);

export async function gapCourseInput(at: string, self: string | number, runs = RUNS): Promise<Obj> {
  const iface = sideIface(GAP_COURSE) as Obj;
  iface['side']['units']['self'] = self;
  return { piece: at, bots: [jumper(0, REGIONS)], runs, seed: SEED, span: { steps: SPAN }, goals: goalsOf(REGIONS), play: await lockPlay(iface) };
}

const AGREE = {
  playtest: 'REQ-5983-PLAYTEST',
  expect: { move: { speed: GAP_COURSE.form.run }, jump: { height: GAP_COURSE.form.jump }, climb: { climb: GAP_COURSE.form.climb } },
};
export const checksThatReadSelf = (input: Obj): [string, Obj][] => [
  ['playtest', playtestSpec(input)],
  ['side.feel', { ...playtestSpec(input), kind: 'side.feel', feel: { playtest: AGREE.playtest } }],
  ['controls.agree', { ...playtestSpec(input), kind: 'controls.agree', agree: AGREE, brief: { agree: AGREE } }],
  ['logic.edges', { ...playtestSpec(input), kind: 'logic.edges', edges: { playtest: AGREE.playtest, seed: SEED } }],
];
