import { describe, expect, it } from 'vitest';
import { bake, entry, physics, prebuild as prebuildPhysics, statesOf, walk, type State } from '../182/helpers.ts';
import {
  AC, MOVE_IDS, TIMEOUT, arr, bins, courseOf, exampleOf, failsNaming, guideOf, movesOf, none, num, obj, prebuild, sha256, type JsonObject, type Move,
} from './helpers.ts';

prebuild(() => { bins(); });
prebuildPhysics(['shipped']);

const PLANTED = 'guide_moves_body_climbs';
const HERO = 'hero';
const WALK: [number, number, number] = [2, 0, 0];
const TAKE_OFF_X = 5.8;
const NEAR = 0.02;
const RISE = 0.05;

interface Body { radius: number; tall: number; stepHeight: number; g: number; rate: number }
function bodyOf(world: JsonObject): Body {
  const hero = obj(obj(world['bodies'], 'the course world\'s bodies')[HERO], 'the course world\'s body hero');
  expect(hero['kind'], 'hero is a character body').toBe('character');
  const use = obj(arr(hero['shapes'], 'hero\'s shapes')[0], 'hero\'s shape use');
  const capsule = obj(obj(world['shapes'], 'the course world\'s shapes')[String(use['shape'])], 'hero\'s capsule');
  const [radius, half] = [num(capsule['radius'], 'the capsule\'s radius'), num(capsule['half_height'], 'the capsule\'s half height')];
  expect([capsule['kind'], radius, half], 'the body\'s capsule is the controller\'s: radius 0.3 m, half height 0.6 m').toEqual(['capsule', 0.3, 0.6]);
  const character = obj(hero['character'], 'hero\'s character fields');
  const gravity = arr(world['gravity'], 'the course world\'s gravity').map((v) => num(v, 'gravity'));
  return {
    radius, tall: half + radius, stepHeight: num(obj(character['step'], 'hero\'s step')['height'], 'hero\'s step height'),
    g: Math.hypot(...gravity), rate: world['step_rate'] === undefined ? 120 : num(world['step_rate'], 'the course world\'s step rate'),
  };
}

interface Seen { made: boolean; how: string }
let observed: Record<string, Seen> | undefined;
function drive(): Record<string, Seen> {
  if (observed) return observed;
  const course = courseOf(guideOf());
  const controller = exampleOf('controller');
  expect(arr(controller.params['assets'], 'the controller\'s assets'), 'the guide\'s course is the controller\'s static.shapes@1 asset').toEqual([sha256(course.shapes)]);
  const world = course.world;
  const b = bodyOf(world);
  const steps = 12 * b.rate;
  const low = (s: State): number => s.pos[1] - b.tall;
  const grounded = (s: State): boolean => s.character?.grounded === true;
  const jumpAt = (k: number): JsonObject => entry(k, 'jump', {}, HERO);
  const run = (tracks: JsonObject[][]): State[][] => physics(tracks.map((track) => bake(world, steps, { track, read: [HERO] }))).map((r, i) => statesOf(r, HERO, `the course driven through hero, run ${i}`));
  const [walking] = run([[walk(0, WALK)]]);
  const takeOff = walking!.findIndex((s) => s.pos[0] >= TAKE_OFF_X && grounded(s));
  expect(takeOff, `walking at 2 m/s, hero reaches x ${TAKE_OFF_X} m on the ground`).toBeGreaterThan(0);
  const plain = [walk(0, WALK), jumpAt(takeOff)];
  const [base] = run([plain]);
  const s = base!;
  const onLedge = s.findIndex((x) => grounded(x) && x.pos[0] > 7 && x.pos[0] < 10 && Math.abs(low(x) - 1) <= NEAR);
  const offEdge = onLedge < 0 ? -1 : s.findIndex((x, k) => k > onLedge && !grounded(x));
  const landed = offEdge < 0 ? -1 : s.findIndex((x, k) => k > offEdge && grounded(x));
  expect([onLedge > 0, offEdge > 0, landed > 0], `hero stands on the ledge (step ${onLedge}), walks off its edge (step ${offEdge}) and lands on the floor (step ${landed})`).toEqual([true, true, true]);
  const [buffered, late] = run([[...plain, jumpAt(landed - 3)], [...plain, jumpAt(offEdge + 3)]]);
  const rises = (a: State[], from: number): number => {
    for (let k = from; k < Math.min(a.length, from + b.rate / 2); k++) if (low(a[k]!) > low(s[k]!) + RISE) return k;
    return -1;
  };
  const afterLanding = s.slice(landed);
  const highest = Math.max(...afterLanding.map(low));
  const front = Math.max(...afterLanding.map((x) => x.pos[0] + b.radius));
  expect(front, 'hero walks up to the wall\'s face at x 13 m').toBeGreaterThan(13 - RISE);
  const fall = s.slice(offEdge, landed).map((x) => x.character?.vertical ?? Number.NaN);
  const offGravity = fall.slice(1).findIndex((v, i) => Math.abs(v - fall[i]! + b.g / b.rate) > 1e-3);
  const ground = s.slice(0, takeOff).some((x) => grounded(x) && x.pos[0] >= 0 && x.pos[0] <= 1.5 && Math.abs(low(x)) <= RISE);
  const stepUp = s.slice(0, takeOff).findIndex((x) => grounded(x) && x.pos[0] > 2 && x.pos[0] < 4 && Math.abs(low(x) - 0.35) <= NEAR);
  const buffer = rises(buffered!, landed);
  const coyote = rises(late!, offEdge + 3);
  observed = {
    ground: { made: ground, how: ground ? 'walks the floor grounded' : 'never walks the floor grounded' },
    step_up: { made: stepUp >= 0, how: stepUp >= 0 ? `stands on the 0.35 m step at step ${stepUp}, before any jump` : 'never stands on the 0.35 m step with no jump' },
    ledge_jump: { made: onLedge > 0, how: `stands on the 1 m ledge at step ${onLedge}` },
    jump_buffer: { made: buffer >= 0, how: buffer >= 0 ? `a jump pressed 3 steps before it lands lifts it at step ${buffer}` : 'a jump pressed 3 steps before it lands does nothing as it lands' },
    coyote: { made: coyote >= 0, how: coyote >= 0 ? `a jump pressed 3 steps after it walks off the ledge lifts it at step ${coyote}` : 'a jump pressed 3 steps after it walks off the ledge does nothing' },
    wall_climb: { made: highest > b.stepHeight + NEAR, how: `its lowest point rises at most ${highest.toFixed(3)} m at the wall, against its step height ${b.stepHeight} m` },
    scripted_arc: { made: offGravity >= 0, how: offGravity >= 0 ? `its fall from the ledge leaves gravity's arc ${offGravity + 1} steps in` : 'its fall from the ledge is gravity\'s arc, step for step' },
  };
  return observed;
}

function tableProblems(rows: Move[], seen: Record<string, Seen>): string[] {
  const out: string[] = [];
  if (JSON.stringify(rows.map((r) => r.id)) !== JSON.stringify(MOVE_IDS)) out.push(`the table's rows are ${rows.map((r) => r.id).join(', ')}, not ${MOVE_IDS.join(', ')}`);
  for (const r of rows) {
    if (!r.controller) out.push(`row ${r.id}: the table says the arena controller doesn't make it`);
    if (!r.move.trim() || !r.why.trim()) out.push(`row ${r.id}: its move or why is empty`);
    const s = seen[r.id];
    if (s && s.made !== r.body) out.push(`row ${r.id}: the table says the body ${r.body ? 'makes' : 'doesn\'t make'} it; driven through a character body on the course, hero ${s.how}`);
  }
  return out;
}

describe(`${AC[2]} the guide's moves table against the course driven through a character body`, () => {
  it(`${AC[2]} each row of the table matches the course driven through a character body with the controller's capsule, and the body's lowest point never rises more than its step height at the wall`, () => {
    const seen = drive();
    const rows = movesOf(guideOf());
    const wall = rows.find((r) => r.id === 'wall_climb');
    expect(wall?.body, 'the wall row says the body doesn\'t climb').toBe(false);
    none([...tableProblems(rows, seen), ...(seen['wall_climb']!.made ? [`hero ${seen['wall_climb']!.how}`] : [])], 'the moves table against the course driven through a character body');
  }, TIMEOUT);

  it(`${AC[2]} ${PLANTED}'s table, whose wall row says the body climbs, fails against that run, naming the row`, () => {
    failsNaming(tableProblems(movesOf(guideOf(PLANTED)), drive()), ['row wall_climb'], PLANTED);
  }, TIMEOUT);
});
