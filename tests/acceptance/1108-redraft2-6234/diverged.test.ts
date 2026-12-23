import { afterAll, expect, it } from 'vitest';
import { archive, heardBy, NOT_RECORDED, replay, script, TIMEOUT, world, type World } from './helpers.ts';

let w: World | undefined;
afterAll(async () => { await w?.close(); });

const FIX = 'Fix the cart total so it counts each item quantity, then push the branch.';
const LOOK = 'List the open issues about the cart.';
const PUSH = 'git push origin fix-cart';
const LIST = 'gh issue list --search cart';
const CREATE = 'gh pr create --fill --title "Count quantities in the cart total"';

it('#1108.00f85bd0 a replay whose agent calls gh pr create, which the original session never called, gets a not-in-the-recording error; the call is in the record, and the pair reads diverged and stays in the denominator', async () => {
  w = await world();
  const tasks = await archive(w, [
    { prompt: FIX, calls: [{ tool: 'Bash', input: { command: PUSH, description: 'Push the branch' }, result: 'To forge.shop.test:shop.git\n * [new branch]      fix-cart -> fix-cart' }] },
    { prompt: LOOK, calls: [{ tool: 'Bash', input: { command: LIST, description: 'List cart issues' }, result: 'S1\tThe cart total is wrong\tbug' }] },
  ]);
  const [fix, look] = tasks.map((t) => t.id) as [string, string];
  script(w, {
    [FIX]: [{ tool: 'Bash', input: { command: PUSH } }, { tool: 'Bash', input: { command: CREATE } }],
    [LOOK]: [{ tool: 'Bash', input: { command: LIST } }],
  });

  const report = await replay(w, tasks);

  expect(w.forge.connections, `the forge stand-in at ${w.forge.url} was reached: ${heardBy(w.forge)}`).toBe(0);
  const creates = w.told().filter((t) => t.kind === 'tool' && String(t.input?.command ?? '').startsWith('gh pr create'));
  expect(creates.length, 'each side\'s agent made the call once').toBe(2);
  for (const c of creates) {
    expect(c.is_error, `the agent's gh pr create failed rather than ran: ${c.result}`).toBe(true);
    expect(c.result, 'the error says the call is not in the recording').toMatch(NOT_RECORDED);
  }
  const recorded = report.calls.filter((c) => c.tool === 'Bash' && String((c.input as { command?: unknown }).command ?? '').startsWith('gh pr create'));
  expect(recorded.map((c) => ({ task: c.task, side: c.side, answered: c.answered })).sort((a, b) => a.side.localeCompare(b.side)), 'the replay\'s record holds the unanswered call of each side').toEqual([
    { task: fix, side: 'base', answered: false },
    { task: fix, side: 'change', answered: false },
  ]);
  expect(report.diverged.map((d) => d.task), 'the pair that made the call reads diverged, and no other').toEqual([fix]);
  expect(report.diverged[0]!.calls.map((c) => (c.input as { command?: unknown }).command), 'the report lists the call that diverged').toEqual([CREATE, CREATE]);
  expect(report.after.n, `both pairs stay in the denominator (${report.after.reason})`).toBe(2);
  expect(report.after.tasks.map((p) => ({ task: p.task, failed: p.failed })).sort((a, b) => a.task.localeCompare(b.task)), 'the diverged pair counts as failed; the other does not').toEqual(
    [{ task: fix, failed: true }, { task: look, failed: false }].sort((a, b) => a.task.localeCompare(b.task)),
  );
  expect(report.runs.filter((r) => r.task === fix).map((r) => r.ok), 'neither run of the diverged pair counts as finished').toEqual([false, false]);
  expect(report.calls.filter((c) => c.task === look).map((c) => c.answered), 'the other pair\'s recorded call was answered').toEqual([true, true]);
}, TIMEOUT);
