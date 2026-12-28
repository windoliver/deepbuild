import { describe, expect, it } from 'vitest';
import {
  AC, LINUX, MAC, TIMEOUT, blocked, claimRepo, configureHosts, lineFor, logicBin, moduleOf, needLinuxHost, obj, onReferenceMac, pieceOf, prebuild, provenance,
  runJob, sandbox, sha256, show, sourceOf,
} from './helpers.ts';

prebuild(() => { logicBin(); moduleOf(false); });

describe(`${AC[4]} the two build hosts agree, a build path in a custom section is caught, and one host alone is BLOCKED`, () => {
  it(`${AC[4]} clean rebuilds of the fixture on macOS arm64 and Linux x86_64 give one module hash`, () => {
    onReferenceMac();
    needLinuxHost();
    const module = sha256(moduleOf(false));
    const box = sandbox();
    configureHosts(box, ['macos-arm64', 'linux-x86_64']);
    const claim = claimRepo(box);
    const run = runJob(box, claim, sourceOf());
    const modules = [MAC, LINUX].map((host) => {
      const line = lineFor(run, host);
      if (line.state === 'blocked') blocked(`the job couldn't rebuild on ${host.os}/${host.arch}: ${show(line.ask)}`);
      expect(line.state, `the job built on ${host.os}/${host.arch}: ${show(line.ask)}`).toBe('built');
      expect(obj(obj(line.receipt, 'receipt')['host'], 'receipt.host'), 'the receipt names the host it was built on').toMatchObject(host);
      return obj(line.receipt, 'receipt')['module'];
    });
    expect(modules, 'both hosts give the fixture\'s one module hash').toEqual([module, module]);
  }, TIMEOUT);

  it(`${AC[4]} a planted build that writes its absolute build path into a custom section (build_path_section) gives 2 hashes and leaves the claim INCONCLUSIVE, naming that custom section, never PASS`, () => {
    onReferenceMac();
    const box = sandbox();
    configureHosts(box, ['macos-arm64']);
    const claim = claimRepo(box);
    const run = runJob(box, claim, sourceOf(), { planted: 'build_path_section' });
    expect(run.lines.map((l) => l.host), `the planted job built twice on this Mac: ${run.stdout.slice(0, 2000)} ${run.stderr.slice(-1500)}`).toEqual([MAC, MAC].map((h) => expect.objectContaining(h)));
    const modules = run.lines.map((l, i) => String(obj(l.receipt, `the planted receipt ${i}`)['module']));
    expect(new Set(modules).size, `two build paths give 2 module hashes: ${show(modules)}`).toBe(2);
    const v = provenance(box, pieceOf(moduleOf(false), sourceOf()), claim);
    expect(v.verdict, `the claim is INCONCLUSIVE: ${show(v.raw)}`).toBe('INCONCLUSIVE');
    expect(obj(v.differs, 'differs'), 'it names the first differing section, the custom section build_path, and both hashes').toMatchObject({ section: 'build_path' });
    expect([...(obj(v.differs, 'differs')['modules'] as string[])].sort(), 'differs names both module hashes').toEqual([...modules].sort());
  }, TIMEOUT);

  it(`${AC[4]} with only the Mac configured logic.provenance is BLOCKED with one unblock ask naming Linux x86_64`, () => {
    onReferenceMac();
    const box = sandbox();
    configureHosts(box, ['macos-arm64']);
    const claim = claimRepo(box);
    const run = runJob(box, claim, sourceOf());
    expect(lineFor(run, MAC).state, 'the Mac rebuilt the fixture').toBe('built');
    const v = provenance(box, pieceOf(moduleOf(false), sourceOf()), claim);
    expect(v.verdict, `one host alone is BLOCKED: ${show(v.raw)}`).toBe('BLOCKED');
    expect(typeof v.ask, 'one unblock ask').toBe('string');
    expect(String(v.ask), 'the ask names Linux x86_64').toMatch(/Linux x86_64/);
  }, TIMEOUT);
});
