import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  AC, ITEM, LINUX, LOCKFILE, MAC, ROLE, SOURCE_PATHS, TARGET_TRIPLE, TIMEOUT, TOOLCHAIN, arr, blocked, claimRepo, configureHosts, fileAtCommit,
  lineFor, logicBin, moduleFile, moduleOf, needLinuxHost, obj, onReferenceMac, pieceOf, prebuild, provenance, receiptsUnder, runJob, sandbox,
  sha256, show, sourceOf, type Box, type JobRun, type JsonObject,
} from './helpers.ts';

prebuild(() => { logicBin(); moduleOf(false); });

function receiptProblems(receipt: JsonObject | null, commit: string, files: (p: string) => Buffer, key: string, module: string, host: { os: string; arch: string }): string[] {
  if (!receipt) return [`no receipt for ${host.os}/${host.arch}`];
  const problems: string[] = [];
  const want: JsonObject = { item: ITEM, role: ROLE, commit, toolchain: TOOLCHAIN, target: TARGET_TRIPLE, build_key: key, module };
  for (const [field, value] of Object.entries(want)) if (show(receipt[field]) !== show(value)) problems.push(`receipt.${field} is ${show(receipt[field])}, not ${show(value)}`);
  const byPath = (a: { path: unknown }, b: { path: unknown }): number => String(a.path).localeCompare(String(b.path));
  const got = arr(receipt['paths'] ?? null, 'receipt.paths').map((p) => obj(p, 'a receipt path')).map((p) => ({ path: p['path'] ?? null, hash: p['hash'] ?? null })).sort(byPath);
  const wanted = SOURCE_PATHS.map((path) => ({ path, hash: sha256(files(path)) })).sort(byPath);
  if (show(got) !== show(wanted)) problems.push(`receipt.paths is ${show(got)}, not the 3 source paths with their hashes ${show(wanted)}`);
  const lock = obj(receipt['lockfile'] ?? null, 'receipt.lockfile');
  if (lock['path'] !== LOCKFILE || lock['hash'] !== sha256(files(LOCKFILE))) problems.push(`receipt.lockfile is ${show(lock)}`);
  const h = obj(receipt['host'] ?? null, 'receipt.host');
  if (h['os'] !== host.os || h['arch'] !== host.arch) problems.push(`receipt.host is ${show(h)}, not ${show(host)}`);
  return problems;
}

const storeOf = (box: Box, run: JobRun): string => show([MAC, LINUX].map((h) => receiptsUnder(box, lineFor(run, h).build_key).map((r) => r.stamp)) as never);

function reuseProblems(first: JobRun, second: JobRun, before: string, after: string): string[] {
  const problems: string[] = [];
  for (const host of [MAC, LINUX]) {
    const a = lineFor(first, host);
    const b = lineFor(second, host);
    if (b.state !== 'reused') problems.push(`the second claim's job on ${host.os}/${host.arch} is ${b.state}, not reused`);
    if (b.build_key !== a.build_key) problems.push(`the second claim's build key on ${host.os}/${host.arch} is ${b.build_key}, not ${a.build_key}`);
    if (show(b.receipt) !== show(a.receipt)) problems.push(`the second claim's receipt on ${host.os}/${host.arch} differs from the first's`);
  }
  if (after !== before) problems.push(`the stored receipts under the build keys were written again: a rebuild (${before} → ${after})`);
  return problems;
}

describe(`${AC[1]} the runner job rebuilds the fixture from the claim's commit and logic.provenance passes it`, () => {
  it(`${AC[1]} the rebuilt module's hash equals the program's, logic.provenance passes, the receipt names the 3 source paths with their hashes, the toolchain, the build key and the module hash, and a second claim on the same commit reuses it with no rebuild`, () => {
    onReferenceMac();
    needLinuxHost();
    const program = moduleOf(false);
    const module = sha256(program);
    const box = sandbox();
    configureHosts(box, ['macos-arm64', 'linux-x86_64']);
    const claim = claimRepo(box);
    const first = runJob(box, claim, sourceOf());
    const problems: string[] = [];
    for (const host of [MAC, LINUX]) {
      const line = lineFor(first, host);
      if (line.state === 'blocked') blocked(`the job couldn't rebuild on ${host.os}/${host.arch}: ${show(line.ask)}`);
      expect(line.state, `the job built on ${host.os}/${host.arch}: ${show(line.ask)}`).toBe('built');
      expect(line.build_key, 'the build key is a sha256').toMatch(/^[0-9a-f]{64}$/);
      problems.push(...receiptProblems(line.receipt, claim.commit, (p) => fileAtCommit(claim, p), line.build_key, module, host));
      expect(receiptsUnder(box, line.build_key).map((r) => show(r.receipt)), `the job stored its ${host.os} receipt under its build key`).toContain(show(line.receipt));
    }
    expect(problems, 'each host\'s receipt names what the issue lists').toEqual([]);
    expect(existsSync(moduleFile(box, module)), 'the job stored the module by its hash').toBe(true);
    const verdict = provenance(box, pieceOf(program, sourceOf()), claim);
    expect(verdict.verdict, `logic.provenance passes the program: ${show(verdict.raw)}`).toBe('PASS');
    const before = storeOf(box, first);
    const second = runJob(box, claim, sourceOf());
    expect(reuseProblems(first, second, before, storeOf(box, first)), 'the second claim reuses the receipt by its build key').toEqual([]);
  }, TIMEOUT);

  it(`${AC[1]} a planted job that rebuilds whatever its key (rebuild_ignores_key) fails the reuse, naming the rebuild`, () => {
    onReferenceMac();
    needLinuxHost();
    const box = sandbox();
    configureHosts(box, ['macos-arm64', 'linux-x86_64']);
    const claim = claimRepo(box);
    const first = runJob(box, claim, sourceOf(), { planted: 'rebuild_ignores_key' });
    const before = storeOf(box, first);
    const second = runJob(box, claim, sourceOf(), { planted: 'rebuild_ignores_key' });
    const problems = reuseProblems(first, second, before, storeOf(box, first));
    expect(problems.length, 'the criterion fails on the planted job').toBeGreaterThan(0);
    expect(problems.join('\n'), 'the failure names the rebuild').toMatch(/not reused|written again/);
  }, TIMEOUT);
});
