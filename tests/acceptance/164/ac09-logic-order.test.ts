import { describe, expect, it } from 'vitest';
import {
  CRITERIA, FLICKS, LOGIC_MODULES, PLANTED, Script, TIMEOUT, WORLD, bakeOf, countFailures, docId, entryTime, failsNaming, fireStepFailures, firedLaunch, firstStepAtOrAfter, labDoc,
  landingTimes, logicItem, logicJudgesFailTheirPlants, none, obj, arr, presented, programAsset, putAsset, runShow, secs, useBins, useFolders,
  type Bake, type Planted,
} from './helpers.ts';
import { programsBehaveOnPlantedRegions, refereeProgram } from './programs.ts';

const ID = CRITERIA[9];
const bin = useBins(['deep-show']);
const folder = useFolders();
const LAB = docId(1);
const HZ = 60;
const STEPS = 16 * HZ;
const PRESSES = [secs(2.004), secs(8.004)];
type First = 'logic' | 'physics';

interface Read { presses: number[]; bake: Bake; counts: (number | null)[] }
function read(first?: First, planted?: Planted): Read {
  const evidence = folder();
  const program = refereeProgram();
  putAsset(evidence, program.bytes);
  const doc = labDoc({
    title: 'A referee that launches on each press and counts landings', fire: 'none',
    inputs: { kick: firedLaunch('referee', 45, false), lob: firedLaunch('referee', 60, false) },
    items: { referee: logicItem(program.sha, HZ, { reads: [`${WORLD}.occurrences`, 'fire'], writes: { count: { type: 'i32' }, presses: { type: 'i32' } }, fires: { [WORLD]: ['kick', 'lob'] } }) },
    extra: { ...LOGIC_MODULES, assets: { referee_program: programAsset(program.sha) } },
  });
  const s = new Script();
  const shown = s.present(LAB, doc);
  const presses = PRESSES.map((t) => s.enter('p1', 'fire', true, t));
  const world = s.world(LAB);
  const logic = s.logic(LAB, STEPS);
  const r = runShow(bin('deep-show'), evidence, { docs: [LAB], ...(planted ? { planted } : {}) }, s.calls, first ? ['--register-first', first] : []);
  presented(r[shown]!, 'the lab whose logic item fires the world\'s launch inputs and reads its occurrence list');
  expect(r[logic]!['code'], `the logic call answers: ${JSON.stringify(r[logic]).slice(0, 600)}`).toBeUndefined();
  const counts = arr(r[logic]!['steps'], 'the logic run\'s steps').map((step, k) => {
    const value = arr(obj(obj(step, `step ${k}`)['arrays'], `step ${k}'s arrays`)['referee.count'], `step ${k}'s referee.count`)[0];
    return typeof value === 'number' ? value : null;
  });
  return { presses: presses.map((i, n) => entryTime(r[i]!, 'fire', `press ${n + 1}`)), bake: bakeOf(r[world]!, 'the lab\'s world'), counts };
}
const readers = (r: Read): number[] => r.presses.map((t) => firstStepAtOrAfter(t, FLICKS / HZ));
const launched = (r: Read): string[] => fireStepFailures(r.bake.kept.filter((k) => k.kind === 'launch'), readers(r), HZ, 'logic:referee', 'the referee');
const counted = (r: Read): string[] => countFailures(r.counts, landingTimes(r.bake.rows), HZ, 'referee.count', 'the referee');
function sameEitherWay(a: Read, b: Read): string[] {
  const failures: string[] = [];
  const k = a.counts.findIndex((c, i) => c !== b.counts[i]);
  if (k >= 0 || a.counts.length !== b.counts.length) failures.push(`with logic registered first referee.count reads ${a.counts[k] ?? 'nothing'} after logic step ${k}, and with physics first ${b.counts[k] ?? 'nothing'}`);
  const steps = (r: Read): string => JSON.stringify(r.bake.kept.map((x) => [x.step, x.input]));
  if (steps(a) !== steps(b)) failures.push(`with logic registered first the launches are ${steps(a)}, and with physics first ${steps(b)}`);
  return failures;
}
const kept = new Map<string, Read>();
const clean = (first?: First): Read => { const key = first ?? 'default'; if (!kept.has(key)) kept.set(key, read(first)); return kept.get(key)!; };
const selfChecks = (): void => { logicJudgesFailTheirPlants(); programsBehaveOnPlantedRegions(); };

describe(`${ID} a logic item that fires the world's launch on each press and counts landings runs in turn with the world`, () => {
  it(`${ID} each press launches the ball at the physics step that shares the time of the logic step that read it`, () => {
    selfChecks();
    const r = clean();
    expect(readers(r), 'the fixture: the presses at 2.004 s and 8.004 s are read by logic steps 121 and 481').toEqual([121, 481]);
    none(launched(r), 'two launches from the referee, at physics steps 242 and 962');
  }, TIMEOUT);

  it(`${ID} the count rises at the first logic step after each landing's physics step`, () => {
    selfChecks();
    const r = clean();
    const landings = landingTimes(r.bake.rows);
    expect(landings.map((l) => (l.t / (FLICKS / 120)) % 2), 'the fixture: one landing ends on a logic step\'s time and one between two').toEqual(expect.arrayContaining([0, 1]));
    none(counted(r), 'referee.count against the world\'s own landings');
  }, TIMEOUT);

  it(`${ID} the counts are the same whichever of the two canvas modules registered first`, () => {
    selfChecks();
    const [logicFirst, physicsFirst] = [clean('logic'), clean('physics')];
    none([...counted(logicFirst), ...counted(physicsFirst), ...launched(logicFirst), ...launched(physicsFirst)], 'each order launches and counts as the criterion says');
    none(sameEitherWay(logicFirst, physicsFirst), 'deep-show run --register-first logic against --register-first physics');
  }, TIMEOUT);

  it(`${ID} a planted scheduler that runs a shared time's steps in registration order (${PLANTED.registrationOrder}) fails with physics registered first, naming the logic step`, () => {
    selfChecks();
    const r = read('physics', PLANTED.registrationOrder);
    failsNaming([...launched(r), ...counted(r), ...sameEitherWay(clean('logic'), r)], [/logic step \d+/], PLANTED.registrationOrder);
  }, TIMEOUT);
});
