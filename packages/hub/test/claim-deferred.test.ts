import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BEHAVIOR, CHECK_FILE, cleanup, CLI, draftFor, makeWorld, NODE, parseObject, req, RESET_EMAIL, said, settle, startHub, stopHub, type Ev, type Hub, type Line } from '../../../tests/acceptance/29/h-d.ts';
import { claimsSince, listed, lockedTask, Session } from '../../../tests/acceptance/29-ids-claims/hub.ts';

const WATCH = 'bw29deferred';
const WATCH_MS = 45_000;
const MINUTES = 60_000;
let hub: Hub | undefined;
afterEach(async () => {
  if (hub) await stopHub(hub);
  hub = undefined;
  await cleanup();
});

async function watched(s: Session): Promise<void> {
  const r = await s.call('Monitor', { command: 'tail -F build.log', description: 'the build log', timeout_ms: WATCH_MS }, { response: { taskId: WATCH, timeoutMs: WATCH_MS, persistent: false } });
  if (!r.allowed) throw Error('BLOCKED: the Monitor call must be allowed');
}
function woken(s: Session): Promise<void> {
  const text = `<task-notification>\n<task-id>${WATCH}</task-id>\n<summary>Monitor event: "the build log"</summary>\n<event>built</event>\n</task-notification>`;
  return (s as unknown as { submit(text: string, entry: Line): Promise<void> }).submit(text, { isMeta: true, promptSource: 'system', turnOrigin: 'task_notification' });
}
async function ranAll(s: Session, claim: string): Promise<void> {
  const tool_input = { check: 'all', claim };
  const agent = (s as unknown as { agent: { run(cmd: string, args: readonly string[], cwd: string, input: string, timeoutMs: number): Promise<{ stdout: string }> } }).agent;
  const r = await s.call('mcp__deep__deep_run', tool_input, {
    effect: async () => {
      const input = [
        { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code', version: '0' } } },
        { jsonrpc: '2.0', method: 'notifications/initialized' },
        { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'deep_run', arguments: tool_input } },
      ].map((m) => JSON.stringify(m)).join('\n') + '\n';
      const ran = await agent.run(NODE, [CLI, 'mcp'], s.cwd, input, 60_000);
      const reply = ran.stdout.split('\n').map(parseObject).find((m) => m?.id === 2);
      if (!reply?.result || reply.result.isError) throw Error(`BLOCKED: deep_run must run the claim's checks: ${ran.stdout.slice(-1500)}`);
      return reply.result.content;
    },
  });
  if (!r.allowed) throw Error('BLOCKED: the deep_run call must be allowed');
}
const runsOf = (events: readonly Ev[], claim: string, check: string) => events.filter((e) => e.kind === 'run.started' && e.data.claim === claim && e.data.check === check);

describe("stops a monitor's watch holds are claimed once it ends (#29)", () => {
  it("claims each of two held stops' own asks once, though the second stop came while the first still waited", async () => {
    const w = makeWorld({ drafts: [draftFor(BEHAVIOR, { deliverables: ['src/auth.ts'] }), draftFor(RESET_EMAIL, { deliverables: ['src/users.ts'] })] });
    hub = await startHub(w);
    const s = new Session(w);
    await s.start();
    await s.typed(BEHAVIOR);
    const a = await lockedTask(hub, s, BEHAVIOR);
    await watched(s);
    await s.edit('src/auth.ts', 'return token.exp > 0;', 'return token.exp * 1000 > Date.now();');
    await s.stop('Expired tokens are rejected now.');
    await s.typed(RESET_EMAIL);
    const b = await lockedTask(hub, s, RESET_EMAIL);
    await s.edit('src/users.ts', 'return { id };', 'return { id, resetEmail: true };');
    await s.stop('Reset emails go out now.');
    await settle(hub, (events) => events.some((e) => e.kind === 'claim.made' && e.session === s.id), WATCH_MS + 2 * MINUTES);
    const { byTask } = await claimsSince(hub, s, 0);
    expect(byTask.get(a.ref)?.length ?? 0, `the first stop's turn edited ${a.ref}'s src/auth.ts, so once the watch ends it is claimed once: ${listed(byTask)}`).toBe(1);
    expect(byTask.get(b.ref)?.length ?? 0, `the second stop's turn was opened for ${b.ref}, so once the watch ends it is claimed once: ${listed(byTask)}`).toBe(1);
  }, 5 * MINUTES);

  it("judges a deep_claim's claim once against its locked checks when deep_run ran it between two stops a watch holds", async () => {
    const w = makeWorld({ drafts: [draftFor(BEHAVIOR, { requirements: [req('R1', 'expired tokens are rejected', { check: CHECK_FILE })] })] });
    writeFileSync(join(w.repo, '.deepbuild', 'done.yaml'), 'checks:\n  unit: { type: command, run: "true" }\n');
    writeFileSync(join(w.home, '.claude.json'), JSON.stringify({ projects: { [w.repo]: { hasTrustDialogAccepted: true } } }));
    hub = await startHub(w);
    const s = new Session(w);
    await s.start();
    await s.typed(BEHAVIOR);
    const a = await lockedTask(hub, s, BEHAVIOR);
    await watched(s);
    await s.edit('src/auth.ts', 'return token.exp > 0;', 'return token.exp * 1000 > Date.now();');
    await s.commit('Reject expired tokens');
    const handle = String((await s.deepClaim({ task_ref: a.ref })).claim ?? '');
    await s.stop('Done.');
    await woken(s);
    await ranAll(s, handle);
    await s.stop('Still done.');
    const ended = (es: Ev[]) => es.some((e) => e.kind === 'verdict.made' && (e.subject === handle || e.data.claim === handle)) && es.some((e) => e.kind === 'session.reading' && e.session === s.id && String(e.data.reading).startsWith('Its monitor'));
    const events = await settle(hub, (es) => ended(es) && runsOf(es, handle, CHECK_FILE).length > 0, WATCH_MS + 2 * MINUTES);
    expect(runsOf(events, handle, CHECK_FILE).map(said), `${handle} is judged once against ${a.ref}'s locked definition, so its check ${CHECK_FILE} runs for it once`).toHaveLength(1);
  }, 5 * MINUTES);
});
