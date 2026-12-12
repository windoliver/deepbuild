import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { AC, cleanup, developerId, extractPackage, machOs, notSignedBy, onMac, release, tempDir } from './helpers.ts';

afterAll(cleanup);

function packageFailures(tgz: string, id: string): { machOs: string[]; failures: string[] } {
  const root = extractPackage(tgz);
  const found = machOs(root);
  return { machOs: found, failures: found.map((file) => notSignedBy(file, id, root)).filter((f): f is string => f !== null) };
}

function adHocPackage(): string {
  const dir = tempDir('dh1833w-');
  const bin = join(dir, 'package', 'bin');
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(dir, 'package', 'package.json'), JSON.stringify({ name: '@deepbuild/deep-hook-darwin-arm64', version: '0.0.0', os: ['darwin'], cpu: ['arm64'] }));
  copyFileSync('/usr/bin/true', join(bin, 'deep-hook'));
  const signed = spawnSync('codesign', ['--force', '--sign', '-', join(bin, 'deep-hook')], { encoding: 'utf8' });
  if (signed.status !== 0) throw Error(`codesign couldn't sign the planted deep-hook ad hoc: ${signed.stderr}`);
  const tgz = join(dir, 'deep-hook-darwin-arm64-0.0.0.tgz');
  const packed = spawnSync('tar', ['-czf', tgz, '-C', dir, 'package'], { encoding: 'utf8' });
  if (packed.status !== 0) throw Error(`tar couldn't pack the planted package: ${packed.stderr}`);
  return tgz;
}

describe(`${AC[7]} every Mach-O the per-platform package extracts is signed with the release's Developer ID`, () => {
  it(`${AC[7]} each Mach-O in the release's darwin deep-hook packages, extracted as npm extracts them, passes codesign --verify --strict and names the release's Developer ID`, () => {
    onMac();
    const r = release();
    const id = developerId();
    const packages = r.archives.filter((a) => a.name.startsWith('@deepbuild/deep-hook-darwin-'));
    if (!packages.length) expect.fail(`${AC[7]} the release at ${r.folder} ships no darwin deep-hook package: ${r.archives.map((a) => a.name).join(', ')}`);
    for (const p of packages) {
      const { machOs: found, failures } = packageFailures(join(r.folder, p.file), id);
      expect(found.length, `${AC[7]} ${p.name} holds no Mach-O to check`).toBeGreaterThan(0);
      expect(failures, `${AC[7]} ${p.name}: every Mach-O must pass codesign --verify --strict and name ${id}`).toEqual([]);
    }
  });

  it(`${AC[7]} (wrong program) a darwin package whose deep-hook is signed ad hoc fails, naming bin/deep-hook and the Developer ID it lacks`, () => {
    onMac();
    const id = 'Developer ID Application: DeepBuild Release (ABCDE12345)';
    const { machOs: found, failures } = packageFailures(adHocPackage(), id);
    expect(found).toHaveLength(1);
    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain('bin/deep-hook');
    expect(failures[0]).toContain(id);
    expect(failures[0]).toMatch(/ad hoc/);
  });
});
