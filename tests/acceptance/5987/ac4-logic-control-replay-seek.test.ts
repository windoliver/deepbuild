import { describe, expect, it } from 'vitest';
import {
  AC, ARENA_STEPS, BOOST, CAR, CHECKPOINTS, DRAG, DROPS_THRUST, GO_AT, PILOT, PLAIN_TRACK, PUCK, PUSH, STOP_AT, TIMEOUT, arenaBakeCall,
  arenaScene, arenaWorld, asTrack, ask, bake, firstDiff, hashes, keptOf, keptText, pilotProgram, prebuild, prebuildShows, presented,
  putEvidence, replacedFailures, runShow, scenario, seekCall, seekFailures, showCall, showWith, size, statesOf, thrust, useTemp,
  type JsonObject, type Kept, type State,
} from './helpers.ts';

prebuild();
prebuildShows([[]]);

const ID = AC[4];
const temp = useTemp();
const READ = [CAR, PUCK];
const DOC = '01JB5987D00000000000000001';

function straightAndSeeks(track: JsonObject[], planted?: typeof DROPS_THRUST): string[] {
  const store = temp();
  const w = arenaWorld();
  const replies = ask([bake(w, ARENA_STEPS, track, READ, { store }), ...CHECKPOINTS.map((c) => seekCall(w, track, ARENA_STEPS, store, c, READ))], planted, 'the arena and its seeks');
  const h = hashes(replies[0], ARENA_STEPS + 1, 'the arena, played straight');
  const bodies: Record<string, State[]> = Object.fromEntries(READ.map((id) => [id, statesOf(replies[0]!, id, ARENA_STEPS + 1, 'the arena, played straight')]));
  return CHECKPOINTS.flatMap((c, i) => seekFailures({ hashes: h, bodies }, replies[1 + i], c, `the seek from step ${c}`));
}

function speedFailures(entries: Kept[], car: State[]): string[] {
  const out: string[] = [];
  for (const e of entries) {
    const f = e.data['force'];
    if (!Array.isArray(f) || f.length !== 3 || f.some((x) => typeof x !== 'number')) { out.push(`step ${e.step}: the fired thrust's force is ${JSON.stringify(f)}, not a vec3`); continue; }
    const [x, y, z] = f as number[];
    const read = (j: number): number[] => { const s = car[j]!; return [size(s.linear), Math.abs(s.linear[2])]; };
    const fits = [0, 1, 2, 3, 4, 5, 6].some((d) => e.step - d >= 0 && read(e.step - d).some((v) => Math.abs(-y! - DRAG * v * v) <= 2e-3 * DRAG * v * v + 0.5));
    if (x !== 0 || z !== PUSH || !fits) out.push(`step ${e.step}: the fired thrust's force ${JSON.stringify(f)} isn't (0, −${DRAG} v², ${PUSH}) for the car's speed v after any of the steps just before`);
  }
  return out;
}

describe(`${ID} thrusts fired by a logic item and derived from a control replay and seek by step hash`, () => {
  it(`${ID} a logic item firing a thrust worked out from .speed at each of its steps and a control's thrusts give the same step hashes on a replay and after a seek from each checkpoint`, () => {
    const program = pilotProgram();
    const ev = temp();
    putEvidence(ev, program.bytes);
    const r = runShow(showWith([]), scenario(ev, [DOC], [showCall(DOC, arenaScene(program)), arenaBakeCall(DOC)]), 'the arena');
    presented(r[0], 'the arena with its pilot and its two buttons');
    const b = keptOf(r[1], 'the arena\'s bake');
    const fired = b.kept.filter((k) => k.from === `logic:${PILOT}`);
    const pressed = b.kept.filter((k) => k.from.startsWith('control:'));
    expect(fired.length >= ARENA_STEPS / 2 - 1 && fired.every((k) => k.kind === 'thrust' && k.target === CAR && k.input === 'downforce'), `the bake keeps a thrust of the car fired by ${PILOT} at each of its 120 steps: ${keptText(fired.slice(0, 6))} …`).toBe(true);
    expect(pressed.map((k) => [k.step, k.kind, k.target, k.input, k.data['force']]), `the bake keeps the two thrusts of the puck the presses derive: ${keptText(pressed)}`)
      .toEqual([[GO_AT, 'thrust', PUCK, 'boost', BOOST], [STOP_AT, 'thrust', PUCK, 'coast', [0, 0, 0]]]);

    const store = temp();
    const w = arenaWorld();
    const track = asTrack(b.kept);
    const replies = ask([bake(w, ARENA_STEPS, track, READ, { store }), ...CHECKPOINTS.map((c) => seekCall(w, track, ARENA_STEPS, store, c, READ))], undefined, 'the replay and its seeks');
    expect(hashes(replies[0], ARENA_STEPS + 1, 'the replay'), 'a replay of the kept entries gives the bake\'s step hashes').toEqual(b.hashes);
    const car = statesOf(replies[0]!, CAR, ARENA_STEPS + 1, 'the replay');
    const bodies: Record<string, State[]> = { [CAR]: car, [PUCK]: statesOf(replies[0]!, PUCK, ARENA_STEPS + 1, 'the replay') };
    const late = fired[fired.length - 1]!;
    expect(-(late.data['force'] as number[])[1]! > 100, `the downforce grows with speed: the last one fired is ${JSON.stringify(late.data['force'])}`).toBe(true);
    expect(speedFailures(fired, car), 'each fired force follows the car\'s .speed').toEqual([]);
    const sought = CHECKPOINTS.flatMap((c, i) => seekFailures({ hashes: b.hashes, bodies }, replies[1 + i], c, `the seek from step ${c}`));
    expect(sought, 'the seeks from each checkpoint against the bake').toEqual([]);
  }, TIMEOUT);

  it(`${ID} a second thrust on one step replaces the first, written either way round`, () => {
    const w = arenaWorld();
    const a = thrust(GO_AT, PUCK, { force: [0, 0, 3] });
    const c = thrust(GO_AT, PUCK, { force: [0, 1, 0] });
    const [ac, cOnly, ca, aOnly] = ask([[a, c], [c], [c, a], [a]].map((t) => bake(w, ARENA_STEPS, t, [])), undefined, 'two thrusts on one step').map((x, i) => hashes(x, ARENA_STEPS + 1, `track ${i}`));
    expect(firstDiff(aOnly!, cOnly!), 'the two thrusts alone differ from the step after theirs').toBe(GO_AT + 1);
    expect([...replacedFailures(ac!, cOnly!, GO_AT, 'force (0, 0, 3) then (0, 1, 0)'), ...replacedFailures(ca!, aOnly!, GO_AT, 'force (0, 1, 0) then (0, 0, 3)')], 'the second replaces the first').toEqual([]);
  }, TIMEOUT);

  it(`${ID} a planted checkpoint that leaves out the held thrust (${DROPS_THRUST}) diverges after the seek and fails, naming the step and the field`, () => {
    expect(straightAndSeeks(PLAIN_TRACK), 'the real program\'s seeks on the same track').toEqual([]);
    const failures = straightAndSeeks(PLAIN_TRACK, DROPS_THRUST);
    expect(failures.length, `${DROPS_THRUST}: the judge that passes the real program finds nothing wrong`).toBeGreaterThan(0);
    const named = failures.find((f) => f.startsWith(`the seek from step ${CHECKPOINTS[0]}`));
    expect(named !== undefined && /first differs at step (60|61)\b/.test(named) && new RegExp(`(${CAR}|${PUCK})'s (pos|rot|linear|angular) is .* at step \\d+`).test(named), `the seek from step ${CHECKPOINTS[0]} fails naming the step and the field: ${failures.join(' | ')}`).toBe(true);
  }, TIMEOUT);
});
