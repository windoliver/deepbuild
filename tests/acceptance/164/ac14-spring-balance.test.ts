import { describe, expect, it } from 'vitest';
import {
  CRITERIA, SPRING, Script, TIMEOUT, bakeOf, balanceIssueFailures, balanceJudgesFailTheirPlants, brief, docId, firstPast, heldFailures, issuesOf, judgedOf, namesWord, none,
  passedFailures, presented, runShow, springDoc, springEnergy, useBins, useFolders, type JsonObject, type Judged,
} from './helpers.ts';

const ID = CRITERIA[14];
const bin = useBins(['deep-show']);
const folder = useFolders();
const [GOOD, SLOW, LOOSE, ALLOWED] = [docId(1), docId(2), docId(3), docId(4)];
const CHECK = { kind: 'lab.balance' };
const WITHIN = SPRING.relative * SPRING.joules;

interface Read { shown: JsonObject[]; energy: Record<string, number[]>; judged: Judged[]; verdicts: JsonObject[] }
function read(): Read {
  const s = new Script();
  const docs: [string, JsonObject][] = [
    [GOOD, springDoc('A mass on a spring at 120 Hz with 4 substeps', 120, 4, SPRING.relative)], [SLOW, springDoc('The same spring at 15 Hz with 1 substep', 15, 1, SPRING.relative)],
    [LOOSE, springDoc('The spring with a balance within 50%', 120, 4, 0.5)], [ALLOWED, springDoc('The spring with a balance within 50%, as its brief allows', 120, 4, 0.5)],
  ];
  const shown = docs.map(([id, d]) => s.present(id, d));
  const worlds = [GOOD, SLOW].map((id) => s.world(id));
  const verdicts = docs.map((_, i) => s.verdict(i + 1));
  const claims = [
    { doc: GOOD, check: CHECK }, { doc: SLOW, check: CHECK }, { doc: LOOSE, check: CHECK, brief: { goal: 'A spring lab whose energy holds' } },
    { doc: ALLOWED, check: CHECK, brief: { goal: 'A spring lab whose energy holds', balance: { within: 0.5 } } },
  ];
  const r = runShow(bin('deep-show'), folder(), { docs: docs.map(([id]) => id), claims }, s.calls);
  const energyOf = (i: number, what: string): number[] => (bakeOf(r[worlds[i]!]!, what).bodies['mass'] ?? []).map(springEnergy);
  presented(r[shown[0]!]!, 'the spring lab with its energy balance');
  presented(r[shown[1]!]!, 'the spring lab planted at 15 Hz with 1 substep');
  return {
    shown: shown.map((i) => r[i]!), energy: { [GOOD]: energyOf(0, 'the spring at 120 Hz'), [SLOW]: energyOf(1, 'the spring at 15 Hz') },
    judged: verdicts.map((i, k) => judgedOf(r[i]!, 'lab.balance', `the verdict on lab ${k + 1}`)), verdicts: verdicts.map((i) => r[i]!),
  };
}
let kept: Read | undefined;
const clean = (): Read => (kept ??= read());

describe(`${ID} a lab's energy balance is read from the bake at every step, and can't be loosened past its brief`, () => {
  it(`${ID} a 1 kg mass on an undamped 400 N/m spring released 0.1 m from rest, at 120 Hz with 4 substeps, holds kinetic plus spring energy at 2.0 J within 1% at every step for 10 s`, () => {
    balanceJudgesFailTheirPlants();
    const r = clean();
    expect(r.energy[GOOD]!.length, 'the bake holds the state after each of 1,200 steps').toBe(1201);
    expect(Math.abs(r.energy[GOOD]![0]! - SPRING.joules), 'released 0.1 m from rest the spring holds 0.5 × 400 × 0.1² = 2.0 J').toBeLessThan(1e-6);
    none(heldFailures(r.energy[GOOD]!, SPRING.joules, WITHIN, 'J', 0, 'the spring at 120 Hz'), 'kinetic plus spring energy, worked here from the mass\'s state after each step');
    none(passedFailures(r.judged[0]!, 'lab.balance on the spring at 120 Hz'), 'the check reads the balance from the bake and passes');
  }, TIMEOUT);

  it(`${ID} the same world planted at 15 Hz with 1 substep drifts past 1% and fails lab.balance, naming the balance, the first step past it and both values`, () => {
    balanceJudgesFailTheirPlants();
    const r = clean();
    const energy = r.energy[SLOW]!;
    const step = firstPast(energy, SPRING.joules, WITHIN);
    expect(step, 'at 15 Hz with 1 substep the energy, worked here from the mass\'s states, passes 2.0 J by more than 1% at some step').not.toBeNull();
    expect(r.judged[1]!.row?.['result'], `lab.balance on the planted world fails: ${brief(r.judged[1]!.row, 900)}`).toBe('FAIL');
    none(balanceIssueFailures(r.judged[1]!.issues, 'energy', step!, energy[step!]!, SPRING.joules, 'the planted world'), 'the failure names the balance energy, the first step past 1% and both values');
    none(passedFailures(r.judged[0]!, 'lab.balance on the spring at 120 Hz'), 'the check that fails the planted world passes the lab');
  }, TIMEOUT);

  it(`${ID} a balance that declares within of 50% in a lab whose brief allows no more than the default is refused at check, naming the balance`, () => {
    balanceJudgesFailTheirPlants();
    const r = clean();
    const raised = [...issuesOf(r.shown[2]!), ...issuesOf(r.verdicts[2]!)].filter((i) => i['severity'] === 'error');
    const naming = raised.filter((i) => namesWord(i, 'energy') && JSON.stringify(i).includes('within'));
    expect(naming.length, `an error names the balance energy and its within: ${brief(raised, 900)}`).toBeGreaterThan(0);
    expect([r.judged[2]!.result, r.judged[2]!.row?.['result']].includes('PASS'), `the lab whose balance is loosened to 50% doesn't pass: ${brief(r.verdicts[2], 700)}`).toBe(false);
    expect(naming.every((i) => i['code'] !== 'lab.balance'), 'it is refused for its within, not failed for a drift: the world holds its energy within 1%').toBe(true);
    presented(r.shown[3]!, 'the same lab under a brief that allows 50%');
    none(passedFailures(r.judged[3]!, 'lab.balance under a brief whose balance.within is 0.5'), 'the brief\'s allowance admits the same balance');
  }, TIMEOUT);
});
