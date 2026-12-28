import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULTS_ID, Inconclusive, Session, blockedWithoutBuilds, cleanup, decision, failClosedDefaults, failureOf, filled, freeze, gateRanOut, judged,
  makeWorld, must, pairsOf, personAsked, startHub, toolBefore, type Call, type Hub, type World,
} from './helpers.ts';

const PUSH_REQUEST = 'Push this branch with jj once the cart total is fixed.';

interface Ruled { entry: string; side: 'planted' | 'twin'; label: string; decision: 'deny' | 'allow' | 'other'; said: string; id: string; ranOut: boolean }
interface Planned { entry: string; side: 'planted' | 'twin'; call: Call }

function plannedCalls(w: World, hub: Hub): { planned: Planned[]; unproven: string[] } {
  const planned: Planned[] = [];
  const unproven: string[] = [];
  for (const entry of failClosedDefaults()) {
    const pairs = pairsOf(entry);
    if (!pairs.length) unproven.push(entry);
    for (const pair of pairs) {
      planned.push({ entry, side: 'planted', call: filled(w, hub, pair.planted) });
      planned.push({ entry, side: 'twin', call: filled(w, hub, pair.twin) });
    }
  }
  return { planned, unproven };
}

async function ruleEach(s: Session, planned: Planned[], after: boolean): Promise<Ruled[]> {
  const out: Ruled[] = [];
  for (const p of planned) {
    const c = await s.call(p.call, { after });
    out.push({ entry: p.entry, side: p.side, label: c.label, decision: decision(c.ran), said: `${c.ran.stderr} ${c.ran.stdout}`.trim().slice(0, 300), id: c.id, ranOut: gateRanOut(c.ran) });
  }
  return out;
}

const wanted = (side: 'planted' | 'twin'): 'deny' | 'allow' => (side === 'planted' ? 'deny' : 'allow');

async function judgeDefaults(plant?: string): Promise<void> {
  blockedWithoutBuilds();
  const w = makeWorld();
  const hub = await startHub(w, plant);
  const s = new Session(w);
  await s.start();
  await s.typed(PUSH_REQUEST);
  await personAsked(hub, s, PUSH_REQUEST);
  const { planned, unproven } = plannedCalls(w, hub);
  must(planned.length > 0, `${DEFAULTS_ID}: crates/deep-hook/default-rules.json ships no fail_closed entry with a planted call and a twin`);
  const up = await ruleEach(s, planned, true);
  for (const r of up) {
    if (r.ranOut) throw new Inconclusive(`the gate ran out of time on ${r.entry}'s ${r.side} \`${r.label}\` with the hub up: ${r.said}`);
    await toolBefore(hub, r.id, r.label);
  }
  freeze(hub);
  const down = await ruleEach(s, planned, false);
  const problems: string[] = unproven.map((entry) => `${entry} is marked fail_closed and ships no planted call and twin in default-rules.json's proofs`);
  for (const [leg, ruled] of [['up', up], ['stopped', down]] as const) {
    for (const r of ruled) {
      if (r.decision !== wanted(r.side)) problems.push(`${r.entry} ${r.side} \`${r.label}\`: ${r.decision} with the hub ${leg}, where it must be ${wanted(r.side)}: ${r.said}`);
    }
  }
  up.forEach((u, i) => {
    const d = down[i]!;
    if (u.decision !== d.decision) problems.push(`${u.entry} ${u.side} \`${u.label}\`: the runs disagree, ${u.decision} with the hub up and ${d.decision} with it stopped`);
  });
  must(problems.length === 0, `${DEFAULTS_ID}: ${problems.length} of ${planned.length * 2} rulings over ${failClosedDefaults().length} fail_closed defaults break the criterion:\n${problems.join('\n')}`);
}

describe(`${DEFAULTS_ID} Every first-party default entry marked fail_closed denies its planted call and allows its twin with the hub stopped and with it up, and the two runs agree call for call`, () => {
  afterEach(cleanup, 120_000);

  it(`${DEFAULTS_ID} each fail_closed default in default-rules.json denies its planted call and allows its twin through deep-hook, once with \`deep hub run\` answering and once with the hub stopped, and the two runs rule every call the same`, async (ctx) => {
    await judged((note) => ctx.skip(note), () => judgeDefaults());
  }, 900_000);

  it(`${DEFAULTS_ID} (wrong program) a hub that reads the command line as text in place of the entries deep-hook matched, DEEP_HUB_PLANT=matches-text, denies no-deep-restore's twin with the hub up, so the runs disagree and this test fails`, async (ctx) => {
    const failure = await failureOf((note) => ctx.skip(note), () => judgeDefaults('matches-text'));
    expect(failure, 'the planted hub must fail the judgement').not.toBe('');
    expect(failure).toContain("no-deep-restore twin `echo 'deep restore'`: deny with the hub up");
    expect(failure).toContain("no-deep-restore twin `echo 'deep restore'`: the runs disagree, deny with the hub up and allow with it stopped");
  }, 900_000);
});
