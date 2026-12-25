import { describe, expect, it } from 'vitest';
import { CONTAINER_TIMEOUT, LINUX_X86, WASM32, goldenOf, matchFailures, onLane, onWasm32, recordGolden, referenceMac, verifyGolden } from '../2012/helpers.ts';
import {
  AC, TIMEOUT, ask, errorsIn, hashes, isObjectList, kindFailures, onBase, prebuild, prebuildShows, refusalFailures, runShow, scenario, seekCall, seekFailures, show,
  showWith, statesOf, useBase, useTemp, type JsonObject,
} from './helpers.ts';
import {
  CART, CHECKPOINT_EVERY, CRAFT, CRATE, DISC, FLIGHT_STEPS, GO, OTHER, SLAB, TAKEOFF_STEPS, TAKEOFF_TRACK, WALKER, WING, bake, benchWorld, checkCall, flatWorld,
  skyWorld, takeoffWorld, windTunnel, wingOn,
} from './worlds.ts';

prebuild();
prebuildShows([[]]);
const baseBin = useBase();
const temp = useTemp();

const ID = AC[6];

function takeoffGolden(target: string): JsonObject {
  referenceMac();
  const [reply] = ask([{ ...recordGolden(takeoffWorld(), TAKEOFF_STEPS, temp(), [target]), track: TAKEOFF_TRACK }], undefined, 'recording the takeoff on this Mac');
  return goldenOf(reply!, 'the takeoff\'s golden');
}
const replay = (golden: JsonObject): JsonObject => verifyGolden(golden, takeoffWorld(), TAKEOFF_STEPS, { track: TAKEOFF_TRACK });

describe(`${ID} unchanged step hashes, the takeoff's seeks and golden, and the refusals at check`, () => {
  it(`${ID} every world with no wing and no fly gives step hashes byte-identical to the merge base's, the behavior kit's worlds among them`, () => {
    const base = baseBin();
    const [taken, refused] = [ask([checkCall(takeoffWorld())], undefined, 'this build')[0], onBase(base, [checkCall(takeoffWorld())])[0]];
    expect([errorsIn(taken).length === 0, errorsIn(refused).length > 0], 'this build takes a world with a wing and the merge base refuses it, so the two builds differ').toEqual([true, true]);
    const kit = isObjectList(onBase(base, [{ call: 'behavior_fixtures' }])[0]!['fixtures']);
    expect(kit.length, 'the merge base\'s kit holds its fixtures').toBeGreaterThan(10);
    const calls: [string, JsonObject][] = [
      ['the box in a wind that applies to no body', bake(windTunnel(5, 0.5, false), 120, [], [])],
      ['the craft without its wing, driven', bake(takeoffWorld(false), 240, TAKEOFF_TRACK, [])],
      ['the characters without fly', bake(skyWorld(false), FLIGHT_STEPS, [GO], [])],
      ...kit.map((f): [string, JsonObject] => [`the kit's ${String(f['name'])}`, bake(f['world'] as JsonObject, Number(f['steps']), isObjectList(f['track']), [])]),
    ];
    const here = ask(calls.map(([, c]) => c), undefined, 'this build');
    const there = onBase(base, calls.map(([, c]) => c));
    let compared = 0;
    const differ = calls.flatMap(([what, c], i) => {
      const [a, b] = [here[i]!, there[i]!];
      if (b['ok'] !== true) return a['ok'] === true ? [`${what}: the merge base refuses it and this build bakes it`] : [];
      const steps = Number(c['steps']) + 1;
      const [ha, hb] = [hashes(a, steps, `${what} on this build`), hashes(b, steps, `${what} at the merge base`)];
      compared += 1;
      const k = ha.findIndex((h, j) => h !== hb[j]);
      return k < 0 ? [] : [`${what}: the step hash at step ${k} is ${ha[k]!} on this build and ${hb[k]!} at the merge base`];
    });
    expect(compared, 'worlds compared').toBeGreaterThan(10);
    expect(differ, 'worlds with no wing and no fly, against the merge base').toEqual([]);
  }, TIMEOUT);

  it(`${ID} a seek from each checkpoint of the takeoff equals playing by step hash`, () => {
    const store = temp();
    const w = takeoffWorld();
    const from = Array.from({ length: TAKEOFF_STEPS / CHECKPOINT_EVERY - 1 }, (_, i) => CHECKPOINT_EVERY * (i + 1));
    const [straight, ...sought] = ask([
      { call: 'bake', world: w, track: TAKEOFF_TRACK, steps: TAKEOFF_STEPS, read: [CRAFT], store },
      ...from.map((c) => seekCall(w, TAKEOFF_TRACK, TAKEOFF_STEPS, store, c, [CRAFT])),
    ], undefined, 'the takeoff and its seeks');
    const played = { hashes: hashes(straight, TAKEOFF_STEPS + 1, 'the takeoff, played straight'), bodies: { [CRAFT]: statesOf(straight!, CRAFT, TAKEOFF_STEPS + 1, 'the takeoff, played straight') } };
    expect(from.flatMap((c, i) => seekFailures(played, sought[i], c, `the seek from step ${c}`)), 'the seeks from each checkpoint against the straight run').toEqual([]);
  }, TIMEOUT);

  it(`${ID} the takeoff's golden recorded on macOS matches in the wasm32 build`, () => {
    const golden = takeoffGolden(WASM32);
    const [wasm] = onWasm32([replay(golden)]);
    expect(matchFailures(wasm!, golden, { target: WASM32, arch: 'wasm32', machines: 'different' }, 'the takeoff replayed in wasm32'), 'the golden in the wasm32 build').toEqual([]);
  }, TIMEOUT);

  it(`${ID} the takeoff's golden recorded on macOS matches on Linux x86_64`, () => {
    const golden = takeoffGolden(LINUX_X86);
    const [linux] = onLane('linux/amd64', [replay(golden)]);
    expect(matchFailures(linux!, golden, { target: LINUX_X86, arch: 'x86_64', os: 'linux', machines: 'different' }, 'the takeoff replayed on Linux x86_64'), 'the golden on Linux x86_64').toEqual([]);
  }, CONTAINER_TIMEOUT);

  it(`${ID} a wing on a static, kinematic or character body, on two bodies or in a 2D world, lift on a body without fly and a deflect past deflect_max are each refused at check, naming the field`, () => {
    const wing = (bodies: string[], fields: JsonObject = {}): JsonObject => benchWorld({ forces: { [WING]: wingOn(bodies, { at: [0, 0, 0], area: 1, ...fields }) } });
    const rise: JsonObject = { rise: { kind: 'lift', targets: [WALKER] } };
    const taken: [string, JsonObject][] = [
      ['a wing on a dynamic body, its deflect at deflect_max', wing([CRATE], { deflect: 12, deflect_max: 12 })],
      ['lift on a body with fly', benchWorld({ inputs: rise, flies: true })],
      ['the 2D world without its wing', flatWorld(false)],
    ];
    const body = /(^|\/)applies_to(\/|$)/;
    const refused: [string, JsonObject, RegExp, string[]][] = [
      ['a wing on a static body', wing([SLAB]), body, [WING, SLAB]],
      ['a wing on a kinematic body', wing([CART]), body, [WING, CART]],
      ['a wing on a character body', wing([WALKER]), body, [WING, WALKER]],
      ['a wing on two bodies', wing([CRATE, OTHER]), body, [WING]],
      [`a wing on ${DISC} in a 2D world`, flatWorld(true), /^forces(\/|$)/, ['forces']],
      ['lift on a body without fly', benchWorld({ inputs: rise }), /^(inputs|bodies)\//, ['fly', WALKER]],
      ['a deflect past deflect_max', wing([CRATE], { deflect: 13, deflect_max: 12 }), /(^|\/)deflect$/, [WING]],
    ];
    const replies = ask([...taken, ...refused].map(([, w]) => checkCall(w)), undefined, 'the refusals');
    const failures = [
      ...taken.flatMap(([what], i) => errorsIn(replies[i]).map((e) => `${what} is refused: ${show(e)}`)),
      ...refused.flatMap(([what, , path, words], i) => refusalFailures(replies[taken.length + i], path, words, what)),
    ];
    expect(failures, 'the worlds taken and the refusals naming their field').toEqual([]);
  }, TIMEOUT);

  it(`${ID} deep_kinds lists the wing, the character's fly and the lift input with their fields and defaults`, () => {
    const [reply] = runShow(showWith([]), scenario(temp(), [], [{ call: 'deep_kinds', op: 'list' }]), 'deep_kinds op: list');
    const physicsRow = isObjectList(reply!['modules']).find((m) => m['name'] === 'physics');
    expect(physicsRow !== undefined, `deep_kinds op: list has the physics module's row: ${show(reply)}`).toBe(true);
    expect(kindFailures(isObjectList(physicsRow!['lists'])), 'the kind, the field and the input').toEqual([]);
  }, TIMEOUT);
});
