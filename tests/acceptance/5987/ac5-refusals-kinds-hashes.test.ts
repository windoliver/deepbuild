import { describe, expect, it } from 'vitest';
import {
  AC, BALL, CHARACTER, DISC, KINEMATIC, STATIC, TIMEOUT, TURN_STEPS, ask, bake, checkCall, errorsIn, flatWorld, floorCar,
  hashes, namingErrors, onBase, prebuild, prebuildShows, runShow, scenario, show, showWith, targetWorld, thrustEntryFailures, turningWorld,
  useBase, useTemp, type JsonObject,
} from './helpers.ts';

prebuild();
prebuildShows([[]]);
const baseBin = useBase();

const ID = AC[5];
const temp = useTemp();

describe(`${ID} refusals at check, the deep_kinds entry, and unchanged step hashes for worlds without thrust`, () => {
  it(`${ID} a thrust on a static, kinematic or character body, or in a 2D world, is refused at check naming the input and the target`, () => {
    const cases: [string, JsonObject, string][] = [
      ['a static body', targetWorld(STATIC), STATIC],
      ['a kinematic body', targetWorld(KINEMATIC), KINEMATIC],
      ['a character body', targetWorld(CHARACTER), CHARACTER],
      ['a dynamic body in a 2D world', flatWorld(), DISC],
    ];
    const replies = ask([checkCall(targetWorld(BALL)), ...cases.map(([, w]) => checkCall(w))], undefined, 'the refusals');
    expect(errorsIn(replies[0]), 'the same world with the thrust on its dynamic body is taken').toEqual([]);
    const failures = cases.flatMap(([what, , target], i) => namingErrors(replies[1 + i], ['push', target], `a thrust on ${what}`));
    expect(failures, 'each refusal names the input push and its target').toEqual([]);
  }, TIMEOUT);

  it(`${ID} deep_kinds lists thrust with its fields and defaults`, () => {
    const [reply] = runShow(showWith([]), scenario(temp(), [], [{ call: 'deep_kinds', op: 'list' }]), 'deep_kinds op: list');
    const modules = Array.isArray(reply!['modules']) ? reply!['modules'] : [];
    const row = modules.find((m): m is JsonObject => typeof m === 'object' && m !== null && !Array.isArray(m) && m['name'] === 'physics');
    expect(row !== undefined, `deep_kinds op: list has the physics module's row: ${show(reply)}`).toBe(true);
    const lists = Array.isArray(row!['lists']) ? row!['lists'].filter((e): e is JsonObject => typeof e === 'object' && e !== null && !Array.isArray(e)) : [];
    expect(thrustEntryFailures(lists), 'the physics module lists thrust with force, at and torque').toEqual([]);
  }, TIMEOUT);

  it(`${ID} every world that declares no thrust gives step hashes byte-identical to the merge base's, the behavior kit's worlds among them`, () => {
    const base = baseBin();
    const [taken, refused] = [ask([checkCall(turningWorld())], undefined, 'this build')[0], onBase(base, [checkCall(turningWorld())])[0]];
    expect([errorsIn(taken).length === 0, errorsIn(refused).length > 0], 'this build takes a world with a thrust and the merge base refuses it, so the two builds differ').toEqual([true, true]);
    const fixtures = onBase(base, [{ call: 'behavior_fixtures' }])[0]!;
    const kit = (Array.isArray(fixtures['fixtures']) ? fixtures['fixtures'] : []).filter((f): f is JsonObject => typeof f === 'object' && f !== null && !Array.isArray(f));
    expect(kit.length, `the merge base's kit holds its fixtures: ${show(fixtures)}`).toBeGreaterThan(10);
    const calls: [string, JsonObject][] = [
      ['the turning sphere without its thrust', bake(turningWorld(false), TURN_STEPS, [], [])],
      ['the car on the floor without a thrust input, driven', bake(floorCar(false), 240, [{ step: 0, kind: 'drive', target: 'car', data: { force: 2000 } }], [])],
      ...kit.map((f): [string, JsonObject] => [`the kit's ${String(f['name'])}`, bake(f['world'] as JsonObject, Number(f['steps']), Array.isArray(f['track']) ? (f['track'] as JsonObject[]) : [], [])]),
    ];
    const here = ask(calls.map(([, c]) => c), undefined, 'this build');
    const there = onBase(base, calls.map(([, c]) => c));
    const differ: string[] = [];
    let compared = 0;
    calls.forEach(([what, c], i) => {
      const [a, b] = [here[i]!, there[i]!];
      if (b['ok'] !== true) { if (a['ok'] === true) differ.push(`${what}: the merge base refuses it and this build bakes it`); return; }
      const steps = Number(c['steps']) + 1;
      const [ha, hb] = [hashes(a, steps, `${what} on this build`), hashes(b, steps, `${what} at the merge base`)];
      const k = ha.findIndex((h, j) => h !== hb[j]);
      compared += 1;
      if (k >= 0) differ.push(`${what}: the step hash at step ${k} is ${ha[k]!} on this build and ${hb[k]!} at the merge base`);
    });
    expect(compared, 'worlds compared').toBeGreaterThan(10);
    expect(differ, 'worlds without thrust, against the merge base').toEqual([]);
  }, TIMEOUT);
});
