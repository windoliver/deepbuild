import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openAsks, type Asks, type PlanInput } from '@deepbuild/asks';
import { openRecord, type RecordStore } from '@deepbuild/record';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { Hosts } from '../src/hosts.js';
import { Jobs } from '../src/jobs.js';
import { withHub } from './hub.js';

const YOU = { writer: 'app', actor: 'you', scope: 'you' } as const;
const CORE = { writer: 'core', actor: 'you', scope: 'you' } as const;
const DAY = 86_400_000;
const HOST = 'a-host-no-ssh-config-names';
const TOOL = 'upper-paid@1.0.0';
let dir: string;
let now: number;
let record: RecordStore;
let asks: Asks;
let raised: Promise<string>[];
let ran: number;
let hosts: Hosts;
let jobs: Jobs;

function startHub(usd = 0.02): void {
  const raise = (source: string, ask: unknown, plan?: PlanInput): Promise<string> => {
    const handle = asks.raise(CORE, source, ask, plan);
    raised.push(handle);
    return handle;
  };
  const descriptor = { tool: TOOL, params: {}, run: { dir: 'tool', entry: 'upper.mjs' }, cost: { usd }, qualification: null };
  const kind = { kind: 'test.upper', plugin: 'test', descriptor: { schema: { params: {}, inputs: {} }, outputs: { text: {} }, key: [], output_checks: [], qualification: { fixtures: [] } }, tools: [{ tool: TOOL, plugin: 'test', build: 'b', descriptor }] };
  const host = { jobs: () => [kind], jobParams: () => ({}), runJobTool: async () => { ran += 1; return { text: new TextEncoder().encode('ABC') }; } };
  jobs = new Jobs({
    root: dir, now: () => now, triple: 'arm64-darwin', host: () => host as never, raise, keep: async () => 'c'.repeat(64), has: async () => false, licenseOf: async () => undefined,
    read: async () => new Uint8Array(), adopt: async () => {}, send: async () => { throw Error('nothing is sent'); }, row: () => {}, reserve: async ({ run }) => ({ run, status: 'started', reserved: [] }), charge: async () => {}, approve: async () => undefined,
    files: { keep: async () => 'c'.repeat(64), stored: async () => { throw Error('no file is stored'); }, given: async () => { throw Error('no file is stored'); } },
  });
  hosts = new Hosts({ root: dir, now: () => now, plant: undefined, raise, append: async () => undefined, put: async () => '', raw: async () => [], replay: async () => undefined, unknown: async () => undefined, on: () => undefined });
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'deep-no-remembered-'));
  now = Date.now();
  raised = [];
  ran = 0;
  record = await openRecord({ path: join(dir, 'ledger.db'), now: () => now });
  asks = await openAsks({ record, now: () => now, deliver: ({ ask, decision }) => { if (!jobs.answered(ask, decision)) hosts.answered(ask, decision); } });
  startHub();
});
afterEach(async () => {
  await record.close();
  rmSync(dir, { recursive: true, force: true });
});

async function sayNo(ask: string, how: string): Promise<void> {
  if (how === 'your no') return asks.answer(YOU, ask, { option: 'decline', token: 'no' });
  now += 2 * DAY;
  await asks.tick();
}
async function undoAndAllow(ask: string, option: string): Promise<void> {
  await asks.undo(YOU, ask);
  await asks.answer(YOU, ask, { option, plan_hash: (await asks.card(ask)).plan!.hash, token: 'yes' });
}
const paidCall = async () => await jobs.run({ kind: 'test.upper', tool: TOOL, params: null, inputs: [] }) as { status: string; ask: string };
async function startRun(): Promise<{ ask: string | undefined; told: Promise<string> }> {
  const before = raised.length;
  const told = hosts.granted(HOST).then(() => 'starts', (error: Error) => error.message);
  await new Promise((done) => setImmediate(done));
  return { ask: await raised[before], told };
}

it.each(['your no', 'its deadline'])('after %s the same paid call is refused naming its ask, by a hub started again too, and another price is another question', async (how) => {
  const { ask } = await paidCall();
  await sayNo(ask, how);
  const refused = { status: 'refused', reason: `${ask} closed without a yes, so ${TOOL} didn't run; go on without it` };
  expect(await paidCall()).toEqual(refused);
  startHub();
  expect(await paidCall(), 'once the hub started again').toEqual(refused);
  expect(raised).toHaveLength(1);
  startHub(0.03);
  expect((await paidCall()).status, 'at another price').toBe('held');
  expect(ran).toBe(0);
});

it('a yes once the deadline said no runs the paid call once, and your standing rule lifts a no', async () => {
  const { ask } = await paidCall();
  await sayNo(ask, 'its deadline');
  startHub();
  await undoAndAllow(ask, 'run');
  expect((await paidCall()).status, 'after your yes').toBe('done');
  const next = await paidCall();
  expect(next.status, 'your yes covered one run').toBe('held');
  await sayNo(next.ask, 'your no');
  expect((await paidCall()).status).toBe('refused');
  jobs.rule(TOOL, 0.02);
  expect((await paidCall()).status, 'under your standing rule').toBe('done');
  expect(ran).toBe(2);
});

it.each(['your no', 'its deadline'])('after %s the run waiting on a host and the next ones there are refused naming its ask, by a hub started again too', async (how) => {
  const { ask, told } = await startRun();
  await sayNo(ask!, how);
  const next = await startRun();
  expect(next.ask, 'asked again').toBeUndefined();
  startHub();
  const later = await startRun();
  expect(later.ask, 'asked again once the hub started again').toBeUndefined();
  const refused = `${ask} closed without a yes, so runs as you on ${HOST} stay off; go on without them.`;
  expect(await Promise.all([told, next.told, later.told])).toEqual([refused, refused, refused]);
});

it('a yes once the deadline said no lets runs start on the host', async () => {
  const { ask } = await startRun();
  await sayNo(ask!, 'its deadline');
  startHub();
  await undoAndAllow(ask!, 'allow');
  const next = await startRun();
  expect(next.ask, 'asked again').toBeUndefined();
  expect(await next.told).toBe('starts');
});

it("a deadline that passed while the hub was stopped reaches the paid call that waited on it", async () => {
  await withHub(async (root, _home, hub) => {
    const kept = join(root, 'jobs.json');
    let ask!: string;
    await hub.restart({}, async () => {
      now -= 2 * DAY;
      const old = await openRecord({ path: join(root, 'ledger.db'), now: () => now });
      const oldAsks = await openAsks({ record: old, now: () => now, deliver: () => undefined });
      const key = 'c'.repeat(64);
      ask = await oldAsks.raise(CORE, 'job.paid', {
        kind: 'authority', may_answer: 'trusted_path', question: `Run ${TOOL} for test.upper once, at $0.02 a run?`,
        options: [{ id: 'run', label: 'Run it once', decision: 'allow' }, { id: 'decline', label: "Don't run it", decision: 'deny' }],
        recommended: null, deadline: now + DAY, fallback: 'you', default: 'decline', provisional: false, owner: 'you', key, pinned_to: { kind: 'evidence', ref: key },
      }, { steps: [{ does: `Run the paid tool ${TOOL} once`, changes: [], undo: null, public: false, cost: 0.02 }], diff: key });
      await old.close();
      writeFileSync(kept, JSON.stringify({ cache: {}, rules: {}, paid: { [ask]: { decision: null, kind: 'test.upper', key, usd: 0.02, issue: 'paid' } } }));
    });
    await expect.poll(() => (JSON.parse(readFileSync(kept, 'utf8')) as { paid: Record<string, { decision: string | null }> }).paid[ask]?.decision, { timeout: 20_000 }).toBe('deny');
  });
}, 60_000);
