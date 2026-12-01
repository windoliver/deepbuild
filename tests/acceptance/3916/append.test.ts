import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { openAsks } from '../../../packages/asks/src/index.ts';
import { validate } from '../../../packages/contracts/src/index.ts';
import { openExtensionHost, openTrust, packageDigest } from '../../../packages/extension-host/src/index.ts';
import { openLeases, type Lease, type LeaseTable } from '../../../packages/leases/src/index.ts';
import { openRecord, ulid, type Connection, type EventInput, type RecordStore } from '../../../packages/record/src/index.ts';
import { openSupervisor } from '../../../packages/supervisor/src/index.ts';

for (const key of Object.keys(process.env)) if (key.startsWith('CLAUDE') || key.startsWith('DEEP_') || key === 'AI_AGENT') delete process.env[key];

const made: string[] = [];
const tempDir = (): string => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'dh3916-')));
  made.push(dir);
  return dir;
};
afterAll(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

// deadline: the supervisor's ask unblock deadline, as the extension host's own tests set it; no ask is raised here
const UNBLOCK_MS = 86_400_000;
// deadline: the package's one check run, which makes its appends and answers; a run that hangs ends overran instead of holding the test
const CALL_MS = 30_000;
// deadline: bounds one test's install, conformance, load and check run, so a host that hangs fails the test instead of holding the file open
const TEST_MS = 120_000;

const CORE: Connection = { writer: 'core', actor: 'you', scope: 'you' };
const RIG = { name: 'device.rig', match: 'exact', cap: 10, cooldown: 0, cost: 0 };
const RIG_1 = { host: 'local', kind: 'device.rig', key: 'rig-1' };
const S2 = 'session:S2';
const TASK = 'task:01K74FX2B4D6F8H0K2M4P6R8T0';
const TEXT = 'the retry path is untested';
const ITEM = `3916${'0'.repeat(60)}`;
const KINDS = ['open_item.closed', 'lease.released', 'lease.acquired'];

type Draft = Omit<EventInput, 'id' | 'ts'>;
const stamp = (draft: Draft): EventInput => {
  const ts = Date.now();
  return { ...draft, id: ulid(ts), ts };
};

interface Ground { dir: string; record: RecordStore; table: LeaseTable; lease: Lease; close(): Promise<void> }
async function ground(): Promise<Ground> {
  const dir = tempDir();
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const table = await openLeases({ record, now: Date.now });
  await table.declare('core', RIG);
  const granted = await table.lease({ holder: S2 }, RIG_1, 'exclusive');
  if (granted.status !== 'granted') throw Error(`${S2} was not granted rig-1: ${granted.message}`);
  await record.append(CORE, stamp({ v: 2, kind: 'open_item.opened', data: { task_ref: TASK, text: TEXT, item: ITEM, from: 'section' } }));
  return { dir, record, table, lease: granted.lease, close: () => record.close() };
}

interface Standing { open: string[]; held: { holder: string; key: string; state: string }[]; ledger: { holder: string; state: string }[] }
async function standing(w: Ground): Promise<Standing> {
  const open = ((await w.record.raw('SELECT text FROM open_items WHERE closed IS NULL AND task_ref = ?', [TASK])) as { text: string }[]).map((r) => r.text);
  const held = (await w.table.leases()).map((v) => ({ holder: v.lease.holder, key: v.lease.resource.key, state: v.state }));
  const ledger = ((await w.record.raw('SELECT holder, state FROM leases WHERE kind = ? AND key = ?', [RIG_1.kind, RIG_1.key])) as { holder: string; state: string }[])
    .map((r) => ({ holder: r.holder, state: r.state }));
  return { open, held, ledger };
}
const UNTOUCHED: Standing = { open: [TEXT], held: [{ holder: S2, key: 'rig-1', state: 'held' }], ledger: [{ holder: S2, state: 'held' }] };

async function writtenBy(record: RecordStore, writer: string): Promise<string[]> {
  return (await record.read({ after: 0, limit: 10_000, kinds: KINDS })).filter((e) => e.writer === writer).map((e) => e.kind);
}

const closed = (): Draft => ({ v: 2, kind: 'open_item.closed', data: { task_ref: TASK, text: TEXT, item: ITEM, by: 'evidence' } });
const released = (lease: Lease, proof: string[], subject: boolean): Draft => ({
  v: 2, kind: 'lease.released', ...(subject ? { subject: lease.id } : {}),
  data: { resource: RIG_1, holder: lease.holder, mode: lease.mode, expires: lease.expires, proof },
});
const acquired = (lease: Lease): Draft => ({ v: 3, kind: 'lease.acquired', data: { resource: RIG_1, holder: 'session:S9', mode: 'exclusive', expires: lease.expires } });

const PACKAGE = 'acme/closer';
const AS_PACKAGE = `ext:${PACKAGE}`;
const CHECK = 'ext.closer.report';
const INDEX = [
  "import { readFileSync } from 'node:fs';",
  '',
  "const spec = JSON.parse(readFileSync(new URL('./spec.json', import.meta.url), 'utf8'));",
  '',
  'export default function (deep: any): void {',
  '  deep.registerCheck(spec.check, async () => {',
  '    const calls: string[] = [];',
  '    for (const event of spec.events) {',
  '      try {',
  '        await deep.record.append(event);',
  "        calls.push('appended');",
  '      } catch {',
  "        calls.push('refused');",
  '      }',
  '    }',
  "    return { outcome: 'failed', testsRun: 1, evidence: [], read: [], mask: null, failures: [{ test: 'calls', file: 'index.ts', line: 1, stack: null, assertion: false, message: JSON.stringify(calls) }] };",
  '  });',
  '}',
  '',
].join('\n');

function packageOf(events: EventInput[]): string {
  const folder = tempDir();
  writeFileSync(join(folder, 'index.ts'), INDEX);
  writeFileSync(join(folder, 'spec.json'), JSON.stringify({ check: CHECK, events }));
  const manifest = { id: PACKAGE, version: '1.0.0', digest: '', requires: { preview: ['deep.record.append'] }, access: { words: ['record'] }, checks: [CHECK] };
  writeFileSync(join(folder, 'deepbuild.json'), JSON.stringify(manifest));
  manifest.digest = packageDigest(folder);
  writeFileSync(join(folder, 'deepbuild.json'), JSON.stringify(manifest));
  return folder;
}

interface Tried { calls: string[]; written: string[]; open: Standing['open']; held: Standing['held']; ledger: Standing['ledger']; third: string }
async function packageAppends(builtBy: string | null, drafts: (lease: Lease) => Draft[]): Promise<{ sent: EventInput[]; tried: Tried }> {
  const w = await ground();
  const asks = await openAsks({ record: w.record, now: Date.now, deliver: () => undefined });
  const supervisor = await openSupervisor({ record: w.record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: UNBLOCK_MS } } } });
  mkdirSync(join(w.dir, 'home'));
  const host = await openExtensionHost({ record: w.record, supervisor, trust: await openTrust({ record: w.record, now: Date.now }), home: join(w.dir, 'home'), release: [], now: Date.now, leases: w.table });
  try {
    await host.ready();
    expect(await standing(w), 'before the package loads: the core opened one item and session S2 holds rig-1').toEqual(UNTOUCHED);
    const sent = drafts(w.lease).map(stamp);
    expect(sent.map((e) => validate(`${e.kind}@${e.v}`, { ...e, ...CORE }).ok), 'each event the package sends is well formed: the core could append it').toEqual(sent.map(() => true));
    const installed = await host.install({ from: packageOf(sent), builtBy });
    expect(installed.builtBy).toBe(builtBy);
    const conformance = await host.check(installed);
    expect(conformance.passed, `the package passes conformance: ${conformance.reasons.join('; ')}`).toBe(true);
    const load = await host.load(installed);
    expect(load.status === 'loaded' ? load.place : load.reason, 'the package loads as a non-release one, in the sandbox').toBe('sandbox');
    const result = await host.runCheck(CHECK, { kind: CHECK, runner: 'report', inputs: [], depth: 'unit', oracle: 'code', contract: null }, { checkout: tempDir(), deadline: CALL_MS });
    const told = result.failures[0]?.message;
    if (typeof told !== 'string' || !told.startsWith('[')) throw Error(`the package did not answer what its appends came to: ${JSON.stringify(result)}`);
    const calls = JSON.parse(told) as string[];
    const written = await writtenBy(w.record, AS_PACKAGE);
    const state = await standing(w);
    const third = (await w.table.lease({ holder: 'session:S3' }, RIG_1, 'exclusive')).status;
    return { sent, tried: { calls, written, ...state, third } };
  } finally {
    await host.close();
    await supervisor.close();
    await w.close();
  }
}

describe('#3916.e6a3da03 a non-release package granted record that calls deep.record.append with open_item.closed, lease.released or lease.acquired is refused; the core open item stays open and the other session keeps its lease', () => {
  const origins = [
    { origin: 'an external package (built by no agent)', builtBy: null },
    { origin: 'an agent-built package (built by session:S1)', builtBy: 'session:S1' },
  ];
  const kinds: { kind: string; drafts: (lease: Lease) => Draft[] }[] = [
    { kind: 'open_item.closed', drafts: () => [closed()] },
    { kind: 'lease.released', drafts: (lease) => [released(lease, [], false), released(lease, [], true)] },
    { kind: 'lease.acquired', drafts: (lease) => [acquired(lease)] },
  ];
  const cases = origins.flatMap((o) => kinds.map((k) => ({ ...o, ...k })));

  it.each(cases)('#3916.e6a3da03 $origin whose manifest asks only for the access word record calls deep.record.append with $kind: refused, nothing by it in the record, the item still open, rig-1 still held by session S2 alone and refused to a third session', async ({ builtBy, drafts }) => {
    const { sent, tried } = await packageAppends(builtBy, drafts);
    expect(tried).toEqual({ calls: sent.map(() => 'refused'), written: [], ...UNTOUCHED, third: 'refused' });
  }, TEST_MS);
});

describe('#3916.9081df40 the record refuses open_item.closed and lease.released from non-core writers', () => {
  const writers = [AS_PACKAGE, 'hook', 'cli', 'app', 'mcp:claude-code'];
  const forms: { kind: string; form: string; draft: (lease: Lease) => Draft; after: Pick<Standing, 'open' | 'held'> }[] = [
    { kind: 'open_item.closed', form: 'closing the open item', draft: () => closed(), after: { open: [], held: UNTOUCHED.held } },
    { kind: 'lease.released', form: 'citing no proof', draft: (lease) => released(lease, [], true), after: { open: [TEXT], held: [] } },
    { kind: 'lease.released', form: 'citing an event in the log as its proof', draft: (lease) => released(lease, [lease.id.slice('lease:'.length)], true), after: { open: [TEXT], held: [] } },
  ];
  const cases = writers.flatMap((writer) => forms.map((f) => ({ writer, ...f })));

  it.each(cases)('#3916.9081df40 $kind ($form) appended by $writer is refused and is not in the record, the item stays open and the lease held; the same event appended by the core is accepted and takes effect', async ({ writer, kind, draft, after }) => {
    const w = await ground();
    try {
      expect(await standing(w), 'before the append: the core opened one item and session S2 holds rig-1').toEqual(UNTOUCHED);
      const outcome = await w.record.append({ writer, actor: 'you', scope: 'you' }, stamp(draft(w.lease))).then(() => 'appended', () => 'refused');
      expect({ writer, kind, outcome, written: await writtenBy(w.record, writer), ...(await standing(w)) }).toEqual({ writer, kind, outcome: 'refused', written: [], ...UNTOUCHED });
      const core = await w.record.append(CORE, stamp(draft(w.lease))).then(() => 'appended', (e: unknown) => `refused: ${String((e as Error)?.message ?? e)}`);
      const { open, held } = await standing(w);
      expect({ core, written: (await writtenBy(w.record, 'core')).filter((k) => k === kind), open, held }).toEqual({ core: 'appended', written: [kind], ...after });
    } finally {
      await w.close();
    }
  }, TEST_MS);
});
