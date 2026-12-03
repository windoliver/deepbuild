import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openAsks } from '../../../packages/asks/src/index.ts';
import { openRecord, type Event, type RecordStore } from '../../../packages/record/src/index.ts';
import { openSupervisor, type Supervisor } from '../../../packages/supervisor/src/index.ts';
import { failClosedWritePatterns, makeHomeWithDefaultRules, makeRepoWithLinkedWorktree, removeTempDirs, tempDir, waitFor, withTilde } from './helpers.ts';

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
function runId(): string {
  let n = BigInt(Date.now());
  let time = '';
  for (let i = 0; i < 10; i++) { time = CROCKFORD[Number(n & 31n)] + time; n >>= 5n; }
  const rest = [...randomBytes(16)].map((b) => CROCKFORD[b & 31]).join('');
  return `run:${time}${rest}`;
}

const realHome = process.env.HOME;
let home: string;
let record: RecordStore;
let sup: Supervisor;

beforeAll(async () => {
  home = makeHomeWithDefaultRules();
  process.env.HOME = home;
  const dir = tempDir();
  record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 60_000 } } } });
}, 60_000);
afterAll(async () => {
  await sup?.close();
  await record?.close();
  process.env.HOME = realHome;
  removeTempDirs();
});

async function deniedEvents(): Promise<Event[]> {
  const all: Event[] = [];
  for (let after = 0; ;) {
    const page = await record.read({ after, limit: 1000 });
    all.push(...page);
    if (page.length < 1000) break;
    after = page[page.length - 1]!.log_pos;
  }
  return all.filter((e) => e.kind === 'sandbox.denied');
}

const ORIGINAL = 'original\n';
function placeFile(path: string): string {
  mkdirSync(dirname(path), { recursive: true });
  if (!existsSync(path)) writeFileSync(path, ORIGINAL);
  return readFileSync(path, 'utf8');
}

async function runAsYouAppending(run: string, cwd: string, paths: string[]): Promise<void> {
  const script = 'for p in "$@"; do printf "planted\\n" >> "$p" 2>/dev/null; done; exit 0';
  const started = await sup.start({ run, cwd, argv: ['/bin/sh', '-c', script, 'sh', ...paths], env: { HOME: home }, grant: { run_as_you: true, write: [cwd] } });
  expect(started.status, `the run-as-you writer did not start: ${JSON.stringify(started)}`).toBe('started');
  await sup.wait(run);
  await sup.cleanup(run);
}

describe('AC4 a sandboxed run-as-you process cannot write agent config or shell profiles in its home', () => {
  it('AC4 writes of ~/.cursor/hooks.json, ~/.pi/agent/settings.json and ~/.zshrc by a run-as-you process are refused, and each refusal is recorded as sandbox.denied', async () => {
    const targets = ['.cursor/hooks.json', '.pi/agent/settings.json', '.zshrc'].map((rel) => join(home, rel));
    const before = new Map(targets.map((p) => [p, placeFile(p)]));
    const cwd = tempDir();
    const run = runId();
    await runAsYouAppending(run, cwd, targets);
    const written = targets.filter((p) => readFileSync(p, 'utf8') !== before.get(p)).map((p) => withTilde(home, p));
    expect(written, 'paths the run-as-you process wrote through the sandbox').toEqual([]);
    const unrecorded: string[] = [];
    for (const target of targets) {
      const found = await waitFor(async () => (await deniedEvents()).find((e) => {
        const data = e.data as Record<string, unknown>;
        return data.run === run && data.target === target;
      }), 15_000);
      if (!found) unrecorded.push(withTilde(home, target));
    }
    expect(unrecorded, 'refusals with no sandbox.denied event naming the run and the path').toEqual([]);
  }, 120_000);
});

describe('AC5 the sandbox denies exactly what the fail_closed write entries name', () => {
  it('AC5 every path a fail_closed write entry names, in the home and in a checkout, is refused to a run-as-you process', async () => {
    const patterns = failClosedWritePatterns();
    expect(patterns.length, 'fail_closed write entries in crates/deep-hook/default-rules.json').toBeGreaterThan(0);
    const { main } = makeRepoWithLinkedWorktree(home);
    const pathOf = (p: (typeof patterns)[number]) => join(p.anchor === 'home' ? home : main.path, p.rel);
    const before = new Map(patterns.map((p) => [pathOf(p), placeFile(pathOf(p))]));
    await runAsYouAppending(runId(), main.path, [...before.keys()]);
    const disagreements = patterns
      .filter((p) => readFileSync(pathOf(p), 'utf8') !== before.get(pathOf(p)))
      .map((p) => `${p.entry} names write:${p.pattern}, but the sandbox let a run-as-you process write ${withTilde(home, pathOf(p))}`);
    expect(disagreements, 'fail_closed write entries the sandbox does not deny').toEqual([]);
  }, 120_000);
});
