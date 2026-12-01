import { describe, expect, it } from 'vitest';
import {
  CRITERIA, FLICKS, LOGIC_MODULES, MUZZLE, PLANTED, SPEED, Script, TIMEOUT, WORLD, arr, bakeOf, brief, countFailures, docId, entryTime, failsNaming, fireStepFailures, firedLaunch,
  firstStepAtOrAfter, isObject, labDoc, labWorld, landingFailures, landingTimes, launchVelocity, logicItem, logicJudgesFailTheirPlants, none, obj, off, presented, programAsset, putAsset,
  runPhysics, runShow, secs, useBins, useFolders, vecOr, type Bake, type JsonObject, type JsonValue, type Planted, type Press,
} from './helpers.ts';
import { programsBehaveOnPlantedRegions, relauncherProgram } from './programs.ts';

const ID = CRITERIA[10];
const bin = useBins(['deep-show', 'deep-physics']);
const folder = useFolders();
const LAB = docId(1);
const HZ = 50;
const DELAY = 0.5 * HZ;
const SPAN = 16;
const AT_TIMES = [3, 6.2, 9.1];
const INPUTS: JsonObject = { relaunch: firedLaunch('relauncher', 45, true) };

interface Step { rounds: number | null; done: boolean | null }
interface Read { press: Press; bake: Bake; steps: Step[]; logicCheck: JsonObject | null; worldCheck: JsonObject }
function read(planted?: Planted): Read {
  const evidence = folder();
  const program = relauncherProgram(DELAY);
  putAsset(evidence, program.bytes);
  const doc = labDoc({
    title: 'One press, three launches', from: true, inputs: INPUTS,
    items: { relauncher: logicItem(program.sha, HZ, { reads: [`${WORLD}.occurrences`], writes: { rounds: { type: 'i32' }, done: { type: 'bool' }, due: { type: 'i32' } }, fires: { [WORLD]: ['relaunch'] } }) },
    extra: { ...LOGIC_MODULES, assets: { relauncher_program: programAsset(program.sha) } },
  });
  const s = new Script();
  const shown = s.present(LAB, doc);
  s.enter('p1', 'angle', 45, secs(0.5));
  s.enter('p1', 'speed', SPEED, secs(1));
  const press = s.enter('p1', 'fire', true, secs(2.004));
  const world = s.world(LAB);
  const logic = s.logic(LAB, SPAN * HZ);
  const checked = s.logic(LAB, SPAN * HZ, { check: 'logic.determinism', at_times: AT_TIMES });
  const r = runShow(bin('deep-show'), evidence, { docs: [LAB], ...(planted ? { planted } : {}) }, s.calls);
  presented(r[shown]!, 'the launcher lab with a logic item that relaunches the ball');
  expect(r[logic]!['code'], `the logic call answers: ${brief(r[logic], 600)}`).toBeUndefined();
  const steps = arr(r[logic]!['steps'], 'the logic run\'s steps').map((step, k): Step => {
    const arrays = obj(obj(step, `step ${k}`)['arrays'], `step ${k}'s arrays`);
    const one = (name: string): JsonValue | undefined => (Array.isArray(arrays[name]) ? arrays[name][0] : undefined);
    const [rounds, done] = [one('relauncher.rounds'), one('relauncher.done')];
    return { rounds: typeof rounds === 'number' ? rounds : null, done: typeof done === 'boolean' ? done : done === 1 ? true : done === 0 ? false : null };
  });
  const bake = bakeOf(r[world]!, 'the launcher lab\'s world');
  const track = bake.kept.map((k) => ({ step: k.step, kind: k.kind, target: k.target, input: k.input, data: k.data }));
  const [worldCheck] = runPhysics(bin('deep-physics'), [{ call: 'determinism', world: labWorld({ from: true, inputs: INPUTS }), track, steps: SPAN * 120, at_times: AT_TIMES }]);
  return {
    press: { t: entryTime(r[press]!, 'fire', 'the one press'), deg: 45, speed: SPEED }, bake, steps,
    logicCheck: isObject(r[checked]!['check']) ? r[checked]!['check'] : null, worldCheck: worldCheck!,
  };
}
const readSteps = (r: Read): number[] => landingTimes(r.bake.rows).map((l) => firstStepAtOrAfter(l.t, FLICKS / HZ));
function launchedFailures(r: Read): string[] {
  const launches = r.bake.kept.filter((k) => k.kind === 'launch');
  const failures: string[] = [];
  if (launches.length !== 3) failures.push(`one press makes ${launches.length} launches, not exactly three`);
  launches.forEach((l, i) => { const v = vecOr(l.data['linear']); if (!v || off(v, launchVelocity(45)) > 1e-6) failures.push(`launch ${i + 1} (${l.input}) is at ${JSON.stringify(l.data['linear'] ?? null)} m/s, not 10 m/s at 45°`); });
  const pressed = launches.filter((l) => l.from === 'control:fire');
  if (pressed.length !== 1 || pressed[0]!.step !== firstStepAtOrAfter(r.press.t)) failures.push(`the press derives ${pressed.length} launches (${pressed.map((l) => `step ${l.step}`).join(', ')}), not one at step ${firstStepAtOrAfter(r.press.t)}`);
  const landings = landingTimes(r.bake.rows);
  const flights = launches.map((l): Press => ({ t: l.step * (FLICKS / 120), deg: 45, speed: SPEED }));
  return [...failures, ...landingFailures(landings, flights, MUZZLE[0], 'the launcher lab'), ...fireStepFailures(launches, readSteps(r).slice(0, 2).map((k) => k + DELAY), HZ, 'logic:relauncher', 'the relauncher')];
}
function roundsFailures(r: Read): string[] {
  const landings = landingTimes(r.bake.rows);
  const failures = countFailures(r.steps.map((s) => s.rounds), landings, HZ, 'relauncher.rounds', 'the relauncher');
  const third = readSteps(r)[2];
  if (third === undefined) return [...failures, 'the world holds no third landing for done to turn true at'];
  const wrong = r.steps.findIndex((s, k) => s.done !== (k >= third));
  if (wrong >= 0) failures.push(`relauncher.done reads ${String(r.steps[wrong]!.done)} after logic step ${wrong}, and it turns true at step ${third}, the logic step after the third landing`);
  return failures;
}
const passed = (check: JsonObject | null, kind: string): string[] =>
  check && check['kind'] === kind && check['verdict'] === 'PASS' && Array.isArray(check['failures']) && check['failures'].length === 0 ? [] : [`${kind} at ${AT_TIMES.join(', ')} s reads ${brief(check, 700)}, not PASS with no failure`];
let kept: Read | undefined;
const clean = (): Read => (kept ??= read());
const selfChecks = (): void => { logicJudgesFailTheirPlants(); programsBehaveOnPlantedRegions(); };

describe(`${ID} a logic item that relaunches the ball 0.5 s after each landing turns one press into three launches`, () => {
  it(`${ID} one press makes exactly three launches at 45° and 10 m/s and three landings 10.19 m from the launcher within 0.1 m, each relaunch at the first physics step at or after its logic step`, () => {
    selfChecks();
    none(launchedFailures(clean()), 'the press\'s launch, then two from the relauncher, 25 logic steps after the step that read each landing');
  }, TIMEOUT);

  it(`${ID} rounds reads 1, 2 and 3 from the logic step after each landing, and done turns true at the third`, () => {
    selfChecks();
    none(roundsFailures(clean()), 'relauncher.rounds and relauncher.done at every logic step of 16 s');
  }, TIMEOUT);

  it(`${ID} seeking to any time equals playing by full-state hashes at each checkpoint, plus continuation probes, for the world and the logic`, () => {
    selfChecks();
    const r = clean();
    none(launchedFailures(r), 'the run the checks replay');
    none([...passed(r.logicCheck, 'logic.determinism'), ...passed(r.worldCheck, 'physics.determinism')], 'logic.determinism over the lab and physics.determinism over its world on the entries the bake kept');
  }, TIMEOUT);

  it(`${ID} a planted logic module that writes each fire one step late (${PLANTED.lateFire}) fails, naming the physics step`, () => {
    selfChecks();
    failsNaming(launchedFailures(read(PLANTED.lateFire)), [/is at physics step \d+, not \d+/], PLANTED.lateFire);
  }, TIMEOUT);
});
