import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { JsonValue } from '@deepbuild/contracts';
import { ulid, type Connection } from '@deepbuild/record';
import { askTasks } from './ask-tasks-host.js';

const A = 'make the receipt round its total';
const B = 'make the receipt list its taxes';
let drafts: string | undefined;
let close: () => Promise<void> = async () => undefined;
afterEach(async () => {
  const closing = close;
  close = async () => undefined;
  await closing();
  if (drafts) rmSync(dirname(drafts), { recursive: true, force: true });
  drafts = undefined;
});

const requirement = (text: string) => ({ id: 'R1', text, source_line: 'ask#L1', refuted_by: `a receipt where ${text} does not hold`, check: null, on_base: 'fails', asserts: [], depth: 'unit', oracle: 'code', near_misses: [] });

async function twoAsks() {
  drafts = join(mkdtempSync(join(tmpdir(), 'claim-touched-')), 'drafts.json');
  writeFileSync(drafts, JSON.stringify({ drafts: [
    { ask: A, requirements: [requirement('the total is rounded')], deliverables: ['src/total.ts'], budget: null },
    { ask: B, requirements: [requirement('the taxes are listed')], deliverables: ['src/taxes.ts'], budget: null },
  ] }));
  const host = await askTasks({ ask: A }, null, { drafts });
  const { repo, record, tasks, session, now } = host;
  close = () => record.close();
  mkdirSync(join(repo, 'src'), { recursive: true });
  const write = (file: string, text: string) => writeFileSync(join(repo, file), text);
  write('src/total.ts', 'export const total = (cents: number) => cents;\n');
  write('src/taxes.ts', 'export const taxes = () => [];\n');
  const hook: Connection = { writer: 'hook', actor: 'you', scope: 'you', session, agent: 'claude-code' };
  const a = `session:${session}#0`;
  const b = `session:${session}#1`;
  await tasks.opened({ session, agent: 'claude-code', cwd: repo, thread: 'thread-1', task_ref: a, text: A, prompt: 'p0', at: now() });
  await tasks.opened({ session, agent: 'claude-code', cwd: repo, thread: 'thread-1', task_ref: b, text: B, prompt: 'p1', at: now() });
  const after = async (data: Record<string, JsonValue>) => {
    const at = now();
    await record.append(hook, { v: 3, id: ulid(at), kind: 'tool.after', ts: at, seq: `${at}000000`, data: { paths: [], command: null, call: `call${at}`, outcome: 'ok', ...data } });
  };
  const stopped = async (turn: number) => {
    const at = now();
    const id = ulid(at);
    await record.append(hook, { v: 5, id, kind: 'agent.stop', subject: `session:${session}`, ts: at, seq: `${at}000000`, data: { turn, did_work: true, claim: true, cause: 'unknown', usage: null, outcome: 'finished' } });
    return id;
  };
  const claimAt = (task: string, stop: string) => {
    const turn = { task, stop };
    return tasks.claim(session, 'claude-code', repo, turn);
  };
  const claimedOn = async (task: string) => ((await record.raw("SELECT id FROM events WHERE kind = 'claim.made' AND json_extract(data, '$.task_ref') = ?", [task])) as unknown[]).length;
  return { repo, a, b, write, after, stopped, claimAt, claimedOn };
}

describe("a stop's claims on the open asks whose named files changed since their last claim (#29)", () => {
  it('makes no second claim on an open ask whose named files are unchanged since its last claim', async () => {
    const w = await twoAsks();
    await w.claimAt(w.a, await w.stopped(1));
    w.write('src/taxes.ts', 'export const taxes = () => [{ name: "VAT" }];\n');
    await w.after({ kind: 'edit', paths: [join(w.repo, 'src/taxes.ts')] });
    await w.claimAt(w.b, await w.stopped(2));
    expect(await w.claimedOn(w.a), "src/total.ts, the first ask's only named file, is as it was at that ask's claim").toBe(1);
    expect(await w.claimedOn(w.b), "the second stop claims its own turn's ask").toBeGreaterThan(0);
  });

  it('claims the ask whose named file a failed shell call changed', async () => {
    const w = await twoAsks();
    await w.claimAt(w.a, await w.stopped(1));
    w.write('src/total.ts', 'export const total = (cents: number) => Math.round(cents);\n');
    await w.after({ kind: 'shell', command: "sed -i 's/cents;/Math.round(cents);/' src/total.ts && false", outcome: 'failed' });
    await w.claimAt(w.b, await w.stopped(2));
    expect(await w.claimedOn(w.a), "the failed call still changed src/total.ts, the first ask's named file, so the second stop claims that ask again").toBe(2);
  });

  it('claims the ask whose named file changed with no tool call the hooks saw', async () => {
    const w = await twoAsks();
    await w.claimAt(w.a, await w.stopped(1));
    w.write('src/total.ts', 'export const total = (cents: number) => Math.floor(cents);\n');
    await w.claimAt(w.b, await w.stopped(2));
    expect(await w.claimedOn(w.a), "a background or unseen write changed src/total.ts, the first ask's named file, so the second stop claims that ask again").toBe(2);
  });
});
