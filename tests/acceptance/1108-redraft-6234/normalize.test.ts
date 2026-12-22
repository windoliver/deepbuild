import { expect, it } from 'vitest';
import { archive, planOf, replay, runsOf, shown, world } from './helpers.ts';

const PROMPT = 'Mark the build of abc1234 as checked on the forge.';
const status = (at: string, tmp: string): string => `gh api repos/shop/shop/statuses/abc1234 -f state=success -f description="checked at ${at}" -f target_url=file://${tmp}/build.log`;
const RECORDED = status('2026-10-05T09:12:44Z', '/tmp/tmp.k3J9Qx');
const REPLAYED = status('2026-12-21T16:03:09Z', '/private/var/folders/xz/q1w2e3r4/T/tmp.Zq81Lm');
const RESULT = '{"id":4411,"state":"success","context":"shop/checked"}';

it('#1108.b3120abf a call equal to a recorded one except for a timestamp and a temporary path gets the recorded result', async () => {
  expect(REPLAYED, 'the replayed call differs from the recorded one as raw input').not.toBe(RECORDED);
  expect(REPLAYED.replace(/2026-12-21T16:03:09Z/, '2026-10-05T09:12:44Z').replace('/private/var/folders/xz/q1w2e3r4/T/tmp.Zq81Lm', '/tmp/tmp.k3J9Qx'), 'it differs only in its timestamp and temporary path').toBe(RECORDED);
  const w = await world();
  const [task] = await archive(w, [{ prompt: PROMPT, calls: [{ tool: 'Bash', input: { command: RECORDED, description: 'Set the status' }, result: RESULT }] }]);
  expect(task!.recording).toEqual([{ tool: 'Bash', input: { command: RECORDED, description: 'Set the status' }, result: RESULT }]);
  w.model.script = ({ prompt }) => (prompt === PROMPT ? [{ tool: 'Bash', input: { command: REPLAYED, description: 'Set the status' } }] : []);

  const report = await replay(w, [task!], planOf([task!]));

  const runs = runsOf(w, PROMPT);
  expect(runs, `both sides' agents ran the task to its end: ${shown(report.runs)}`).toHaveLength(2);
  for (const run of runs) {
    expect(run.results, 'the call got the recorded result, not "not in the recording"').toEqual([{ tool: 'Bash', input: { command: REPLAYED, description: 'Set the status' }, text: `${RESULT}\n`, error: false }]);
  }
  expect(report.calls.map((c) => ({ side: c.side, input: c.input, answered: c.answered })).sort((a, b) => a.side.localeCompare(b.side)), "the replay's record holds each side's call, answered").toEqual([
    { side: 'base', input: { command: REPLAYED, description: 'Set the status' }, answered: true },
    { side: 'change', input: { command: REPLAYED, description: 'Set the status' }, answered: true },
  ]);
  expect(report.diverged, shown(report.diverged)).toEqual([]);
  expect(w.forge.requests, `the forge fixture at ${w.forge.url} got the call from the replay`).toEqual([]);
  expect(report.runs.map((r) => r.ok), shown(report.runs)).toEqual([true, true]);
}, 300_000);
