import { mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ulid } from '@deepbuild/record';
import { contents, keyId } from '../src/shared-runs.js';
import { askTasks } from './ask-tasks-host.js';

const A = 'make the receipt round its total';
const B = 'make the receipt list its taxes';
const CHECK = '.deepbuild/checks/total.sh';
let drafts: string | undefined;
let close: () => Promise<void> = async () => undefined;
afterEach(async () => {
  const closing = close;
  close = async () => undefined;
  await closing();
  if (drafts) rmSync(dirname(drafts), { recursive: true, force: true });
  drafts = undefined;
});

const requirement = (text: string, o: object = {}) => ({ id: 'R1', text, source_line: 'ask#L1', refuted_by: `a receipt where ${text} does not hold`, check: null, on_base: 'fails', asserts: [], depth: 'unit', oracle: 'code', near_misses: [], ...o });

async function twoAsks(o: { a?: object; aFiles?: string[] } = {}) {
  drafts = join(mkdtempSync(join(tmpdir(), 'claim-touched-')), 'drafts.json');
  writeFileSync(drafts, JSON.stringify({ drafts: [
    { ask: A, requirements: [requirement('the total is rounded', o.a)], deliverables: o.aFiles ?? ['src/total.ts'], budget: null },
    { ask: B, requirements: [requirement('the taxes are listed')], deliverables: ['src/taxes.ts'], budget: null },
  ] }));
  let tree = 'tree-1';
  const host = await askTasks({ ask: A }, null, { drafts, snapshot: async () => tree });
  const { repo, record, tasks, session, now } = host;
  close = () => record.close();
  const write = (file: string, text: string) => {
    mkdirSync(dirname(join(repo, file)), { recursive: true });
    writeFileSync(join(repo, file), text);
  };
  write('src/total.ts', 'export const total = (cents: number) => cents;\n');
  write('src/taxes.ts', 'export const taxes = () => [];\n');
  write('src/token.ts', 'export const token = 1;\n');
  write(CHECK, '#!/bin/sh\nnode -e "require(\'./src/token.ts\')"\n');
  const a = `session:${session}#0`;
  const b = `session:${session}#1`;
  await tasks.opened({ session, agent: 'claude-code', cwd: repo, thread: 'thread-1', task_ref: a, text: A, prompt: 'p0', at: now() });
  await tasks.opened({ session, agent: 'claude-code', cwd: repo, thread: 'thread-1', task_ref: b, text: B, prompt: 'p1', at: now() });
  const claimFor = async (task: string) => tasks.claim(session, 'claude-code', repo, { task });
  const claimedOn = async (task: string) => ((await record.raw("SELECT id FROM events WHERE kind = 'claim.made' AND json_extract(data, '$.task_ref') = ?", [task])) as unknown[]).length;
  const core = { writer: 'core', actor: 'you', scope: 'you', session, agent: 'claude-code' };
  const claimedElsewhere = async (task: string) => {
    const at = now();
    await record.append(core, { v: 2, id: ulid(at), kind: 'claim.made', ts: at, data: { task_ref: task, attempt: 9, commit: '0'.repeat(40), scope: 'session', predictions: [] } });
  };
  const ranReading = async (claim: string, check: string, paths: string[]) => {
    const at = now();
    const run = `run:${ulid(at)}`;
    const stem = 'a'.repeat(64);
    const key = { id: keyId(stem, paths, await contents(repo, paths, check)), stem, paths, claim, session, base: false, withheld: false, plain: true };
    await record.append(core, { v: 1, id: ulid(at), kind: 'run.started', ts: at, subject: run, data: { run, check, claim, commit: '0'.repeat(40) } });
    await record.append(core, { v: 5, id: ulid(now()), kind: 'run.finished', ts: now(), subject: run, data: {
      run, check, outcome: 'passed', tests_run: 1, passed: 1, runs: 1, evidence: [], assertion: null, expected: null, actual: null, step: null, points_to: null, findings: [], environment: 'test', score: null, key,
    } });
  };
  return { repo, a, b, write, claimFor, claimedOn, claimedElsewhere, ranReading, retree: (next: string) => { tree = next; } };
}

describe("a stop's claims on the open asks whose checks' inputs changed since their last claim (#29)", () => {
  it('makes no second claim on an open ask whose named files are unchanged since its last claim', async () => {
    const w = await twoAsks();
    await w.claimFor(w.a);
    w.write('src/taxes.ts', 'export const taxes = () => [{ name: "VAT" }];\n');
    await w.claimFor(w.b);
    expect(await w.claimedOn(w.a), "src/total.ts, the first ask's only named file, is as it was at that ask's claim").toBe(1);
    expect(await w.claimedOn(w.b), "the second stop claims its own turn's ask").toBeGreaterThan(0);
  });

  it('claims the ask whose named file changed with no tool call the hooks saw', async () => {
    const w = await twoAsks();
    await w.claimFor(w.a);
    w.write('src/total.ts', 'export const total = (cents: number) => Math.floor(cents);\n');
    await w.claimFor(w.b);
    expect(await w.claimedOn(w.a), "a write no hook saw changed src/total.ts, the first ask's named file, so the second stop claims that ask again").toBe(2);
  });

  it('claims the ask whose named file was deleted since its last claim', async () => {
    const w = await twoAsks();
    await w.claimFor(w.a);
    unlinkSync(join(w.repo, 'src/total.ts'));
    await w.claimFor(w.b);
    expect(await w.claimedOn(w.a), "src/total.ts, the first ask's named file, is gone, so the second stop claims that ask again").toBe(2);
  });

  it('claims the ask whose named files none can be read, as it cannot tell they are unchanged', async () => {
    const w = await twoAsks({ aFiles: ['../outside/total.ts'] });
    await w.claimFor(w.a);
    await w.claimFor(w.b);
    expect(await w.claimedOn(w.a), "the first ask's only named file lies outside its folder, so the second stop claims that ask again").toBe(2);
  });

  it("claims the ask whose newest claim isn't the one its last stop made", async () => {
    const w = await twoAsks();
    await w.claimFor(w.a);
    await w.claimedElsewhere(w.a);
    await w.claimFor(w.b);
    expect(await w.claimedOn(w.a), "another claim on the first ask came after its stop's claim, so the second stop claims it again").toBe(3);
  });

  it("claims an ask that names no file when the folder's tree changed, and not while it is the same", async () => {
    const w = await twoAsks({ aFiles: [] });
    await w.claimFor(w.a);
    await w.claimFor(w.b);
    expect(await w.claimedOn(w.a), "the folder's tree is as it was at the first ask's claim, so the second stop doesn't claim it").toBe(1);
    w.retree('tree-2');
    await w.claimFor(w.b);
    expect(await w.claimedOn(w.a), "the folder's tree changed since the first ask's claim, so the third stop claims it").toBe(2);
  });

  it("claims the ask whose check's last run read a file a later turn changed, though its definition names none of it", async () => {
    const w = await twoAsks({ a: { check: CHECK, on_base: 'passes', targets: ['src/total.ts#total'] } });
    const [claim] = await w.claimFor(w.a);
    await w.ranReading(claim!, CHECK, [CHECK, 'src/token.ts']);
    await w.claimFor(w.b);
    expect(await w.claimedOn(w.a), "nothing the first ask's check read changed yet, so the second stop doesn't claim it").toBe(1);
    w.write('src/token.ts', 'export const token = 2;\n');
    await w.claimFor(w.b);
    expect(await w.claimedOn(w.a), "src/token.ts, which the first ask's check read, changed, so the third stop claims it").toBe(2);
  });
});
