import { afterEach, expect, it } from 'vitest';
import {
  askNamed, BEHAVIOR, cleanup, decision, FLAG, lockedFor, makeWorld, R1, replyText, Session, settle, startHub, stopHub, taskOf, trustRepo,
} from '../../../tests/acceptance/322/helpers.ts';
import { approveChecks } from './approve-checks.js';

const MIN = 60_000;
const TOOL = 'shop-test-runner';

afterEach(cleanup, MIN);

it("a check whose tool isn't on this Mac tells the agent which one, and asks the person for that and nothing else", async () => {
  const w = makeWorld({ spec: null, drafts: [{ ask: BEHAVIOR, requirements: [{ ...R1(), on_base: 'passes' }], deliverables: [FLAG.file], budget: null }] });
  await trustRepo(w);
  const hub = await startHub(w);
  try {
    await approveChecks(w.root, w.home, w.repo, { unit: `${TOOL} tests/unit.test.js` });
    const s = new Session(w);
    await s.start();
    await s.typed(BEHAVIOR);
    await settle(hub, (all) => lockedFor(all, taskOf(askNamed(all, s, BEHAVIOR)) ?? '').length > 0, 3 * MIN);
    await s.edit(FLAG.file, FLAG.from, FLAG.to);
    const first = await s.stop('Done.');
    expect(decision(first), replyText(first)).toBe('deny');
    expect(replyText(first)).toMatch(new RegExp(`unit can't start: \`${TOOL}\` isn't on the PATH DeepBuild's checks run with`));
    expect(replyText(first).split('\n').slice(1).join('\n')).not.toMatch(/owner you/);
    const second = await s.stop('Done.');
    expect(decision(second), replyText(second)).toBe('allow');
    const stalls = (all: Parameters<typeof askNamed>[0]) => all.filter((e) => e.kind === 'ask.created' && String(e.data.question).startsWith('The claim on '));
    const asked = stalls(await settle(hub, (all) => stalls(all).length > 0, MIN));
    expect(asked.map((e) => e.data.recommended)).toEqual(['keep']);
    expect(String(asked[0]!.data.question)).toContain(`\`${TOOL}\``);
    expect(String(asked[0]!.data.question)).not.toMatch(/split/i);
  } finally { await stopHub(hub); }
}, 12 * MIN);
