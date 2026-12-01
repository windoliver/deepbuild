import { describe, expect, it } from 'vitest';
import {
  CRITERIA, DUEL, Script, TIMEOUT, bakeOf, balanceIssueFailures, balanceJudgesFailTheirPlants, brief, docId, duelDoc, duelWorld, firstPast, heldFailures, judgedOf, none,
  passedFailures, physicsBakeOf, presented, runPhysics, runShow, useBins, useFolders, type Bake, type JsonObject, type Judged,
} from './helpers.ts';

const ID = CRITERIA[15];
const bin = useBins(['deep-show', 'deep-physics']);
const folder = useFolders();
const [REAL, PLANTED_WORLD] = [docId(1), docId(2)];
const CHECK = { kind: 'lab.balance' };
const STEPS = 240;
const momentum = (b: Bake): number[] => (b.bodies['left'] ?? []).map((s, k) => DUEL.mass * s.linear[0] + DUEL.mass * (b.bodies['right']?.[k]?.linear[0] ?? Number.NaN));
const contactOf = (b: Bake): number | null => b.rows.find((r) => r.kind === 'contact_begin' && [r.a, r.b].includes('left') && [r.a, r.b].includes('right'))?.step ?? null;

interface Read { bakes: Bake[]; judged: Judged[] }
function read(): Read {
  const s = new Script();
  const docs = [duelDoc('Two balls meeting head-on', 'dynamic'), duelDoc('The second ball planted as a kinematic body', 'kinematic')];
  const shown = [REAL, PLANTED_WORLD].map((id, i) => s.present(id, docs[i]!));
  const worlds = [REAL, PLANTED_WORLD].map((id) => s.world(id));
  const verdicts = [s.verdict(1), s.verdict(2)];
  const r = runShow(bin('deep-show'), folder(), { docs: [REAL, PLANTED_WORLD], claims: [{ doc: REAL, check: CHECK }, { doc: PLANTED_WORLD, check: CHECK }] }, s.calls);
  presented(r[shown[0]!]!, 'the duel with its momentum balance');
  presented(r[shown[1]!]!, 'the duel whose second ball is a kinematic body');
  return { bakes: worlds.map((i, k) => bakeOf(r[i]!, `the world of duel ${k + 1}`)), judged: verdicts.map((i, k) => judgedOf(r[i]!, 'lab.balance', `the verdict on duel ${k + 1}`)) };
}
function soughtFailures(): string[] {
  const { balance: _balance, ...world } = duelWorld('dynamic');
  const store = folder();
  const seeks = [30, 55, 90];
  const replies = runPhysics(bin('deep-physics'), [{ call: 'bake', world, steps: STEPS, store }, ...seeks.map((to) => ({ call: 'seek', world, steps: STEPS, store, to, play: STEPS - to }))]);
  const played = momentum(physicsBakeOf(replies[0]!, 'the duel, played'));
  const failures = heldFailures(played, 0, DUEL.within, 'kg·m/s', 0, 'played');
  seeks.forEach((to, i) => {
    const reply: JsonObject = replies[1 + i]!;
    if (reply['ok'] !== true || typeof reply['from'] !== 'number') { failures.push(`the seek to step ${to} answers ${brief(reply, 400)}`); return; }
    const from = reply['from'];
    const sought = momentum(physicsBakeOf({ ...reply, occurrences: [] }, `the seek to step ${to}`));
    if (from > to || sought.length !== STEPS - from + 1) failures.push(`the seek to step ${to} restores step ${from} and holds ${sought.length} states`);
    const k = sought.findIndex((p, j) => !Object.is(p, played[from + j]));
    if (k >= 0) failures.push(`sought to step ${to}, the summed momentum after step ${from + k} is ${sought[k]} kg·m/s, and played ${played[from + k]}`);
  });
  return failures;
}
let kept: Read | undefined;
const clean = (): Read => (kept ??= read());

describe(`${ID} summed momentum holds through an elastic collision, and a kinematic body breaks the balance at the contact step`, () => {
  it(`${ID} two 1 kg balls meeting head-on at 2 m/s and −2 m/s with restitution 1 keep their summed momentum at 0 within 1e-6 kg·m/s across the contact occurrence`, () => {
    balanceJudgesFailTheirPlants();
    const r = clean();
    const [bake] = r.bakes;
    const contact = contactOf(bake!);
    expect(contact, 'the two balls touch: the world writes a contact_begin of left and right').not.toBeNull();
    const [before, after] = [bake!.bodies['left']![contact! - 2]!.linear[0], bake!.bodies['left']![contact! + 4]!.linear[0]];
    expect([Math.round(before), Math.round(after)], 'the left ball comes in at 2 m/s and leaves at −2 m/s').toEqual([2, -2]);
    none(heldFailures(momentum(bake!), 0, DUEL.within, 'kg·m/s', 0, 'the duel'), 'the two balls\' momenta, summed here from their states after every step, before and after the contact');
    none(passedFailures(r.judged[0]!, 'lab.balance on the duel'), 'the check reads the balance from the contact occurrence on and passes');
  }, TIMEOUT);

  it(`${ID} seeking to any time gives the same balance results as playing`, () => {
    balanceJudgesFailTheirPlants();
    none(soughtFailures(), 'seeks to before the contact, to the contact step and to after it, each played on to the end');
  }, TIMEOUT);

  it(`${ID} a planted world whose second ball is a kinematic body breaks the balance at the contact step and fails lab.balance, naming that step`, () => {
    balanceJudgesFailTheirPlants();
    const r = clean();
    const bake = r.bakes[1]!;
    const contact = contactOf(bake);
    expect(contact, 'the planted world\'s balls touch').not.toBeNull();
    const sums = momentum(bake);
    expect(firstPast(sums, 0, DUEL.within, contact!), 'summed here from the states, the momentum is past 1e-6 kg·m/s at the contact step').toBe(contact);
    expect(Math.abs(sums[contact! - 1]!), 'and within 1e-5 kg·m/s of 0 the step before it').toBeLessThan(1e-5);
    expect(r.judged[1]!.row?.['result'], `lab.balance on the planted world fails: ${brief(r.judged[1]!.row, 900)}`).toBe('FAIL');
    none(balanceIssueFailures(r.judged[1]!.issues, 'momentum', contact!, sums[contact!]!, 0, 'the planted world'), 'the failure names the balance momentum and the contact step');
    none(passedFailures(r.judged[0]!, 'lab.balance on the duel'), 'the check that fails the planted world passes the duel');
  }, TIMEOUT);
});
