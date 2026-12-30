import { obj, type JsonObject } from '../190/helpers.ts';
import { piece, type ItemSpec } from '../416/interfaces/helpers.ts';
import { moduleOf, packOf, readOffset, sideLib, writeOffsets } from '../939/helpers.ts';
import { CONTROLS, GAP_COURSE, HALF, HERO, PAD, RATE, SEED, SPAN, bytesOf, goalsOf, jumper, sideIface } from '../1069/fixtures.ts';
import { courseProgram, courseWrites } from '../1069/programs.ts';

export { RUNS, SEED } from '../1069/fixtures.ts';
export const PLANT = 'side-self-takes-any-number';
export const PLANT_RUNS = 2;
export const NAME = 'units.self';
export const WRONG_ARRAYS = [
  { path: `${HERO}.who`, is: 'an f64 array' },
  { path: `${HERO}.pair`, is: 'an i32 array of count 2' },
] as const;

const REGIONS = Object.keys(GAP_COURSE.regions);
const ROW_BYTES = { pos: 16, facing: 4, alive: 4, hp: 4 } as const;

export function pieceWhoseLastUnitPlays(units: 1 | 2): JsonObject {
  const lib = sideLib();
  const writes: Record<string, { type: string; count?: number }> = {
    ...courseWrites(REGIONS, 'vec2'),
    pos: { type: 'vec2', count: units },
    facing: { type: 'i32', count: units }, alive: { type: 'i32', count: units }, side: { type: 'i32', count: units }, hp: { type: 'i32', count: units },
    who: { type: 'f64' }, pair: { type: 'i32', count: 2 },
  };
  const first = writeOffsets(writes, [PAD]);
  const last = Object.fromEntries(Object.entries(ROW_BYTES).map(([name, bytes]) => [name, first[name]! + bytes * (units - 1)]));
  const program = courseProgram({ ...first, ...last }, moduleOf(lib), {
    rate: RATE, form: GAP_COURSE.form, start: GAP_COURSE.start, half: HALF, regions: GAP_COURSE.regions, pos: 'vec2', pad: readOffset(writes, PAD), listFrom: 0, jumps: true,
  });
  const item = { program, writes: writes as never, stepRate: RATE, assets: [bytesOf(GAP_COURSE)], links: [lib] } as ItemSpec;
  const p = piece(SEED, { [HERO]: item }, [packOf(lib)]);
  p['controls'] = CONTROLS;
  p['class'] = 'figure';
  obj(obj(obj(p['items'], 'items')[HERO], HERO)['params'], 'params')['reads'] = [PAD];
  return p;
}

export function ifaceWithSelf(self: number | string): JsonObject {
  const iface = sideIface(GAP_COURSE);
  const side = obj(iface['side'], 'side');
  return { ...iface, side: { ...side, units: { ...obj(side['units'], 'side.units'), self } } };
}

export const jumperInput = (at: string, play: JsonObject, runs: number): JsonObject =>
  ({ piece: at, bots: [jumper(0, REGIONS)], runs, seed: SEED, span: { steps: SPAN }, goals: goalsOf(REGIONS), play });

const PLAYTEST = 'REQ-5983-PLAYTEST';
const AGREE: JsonObject = {
  playtest: PLAYTEST, hold: RATE,
  expect: { move: { speed: GAP_COURSE.form.run }, jump: { height: GAP_COURSE.form.jump }, climb: { climb: GAP_COURSE.form.climb } },
};
export const checksThatReadSelf = (playtest: JsonObject): JsonObject[] => [
  playtest,
  { ...playtest, kind: 'side.feel', feel: { playtest: PLAYTEST } },
  { ...playtest, kind: 'controls.agree', agree: AGREE, brief: { agree: AGREE } },
];
