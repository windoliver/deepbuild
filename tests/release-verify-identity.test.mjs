import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const VERIFY = new URL('../scripts/release-verify.mjs', import.meta.url).pathname;
const IDENTITY = 'Developer ID Application: DeepBuild Release (ABCDE12345)';

function adHocPackage(dir) {
  const bin = join(dir, 'package', 'bin');
  const built = join(dir, 'built');
  mkdirSync(bin, { recursive: true });
  mkdirSync(built, { recursive: true });
  writeFileSync(join(dir, 'package', 'package.json'), JSON.stringify({ name: '@deepbuild/deep-hook-darwin-arm64', version: '0.0.0' }));
  copyFileSync('/usr/bin/true', join(bin, 'deep-hook'));
  assert.equal(spawnSync('codesign', ['--force', '--sign', '-', join(bin, 'deep-hook')]).status, 0);
  copyFileSync(join(bin, 'deep-hook'), join(built, 'deep-hook'));
  const tgz = join(dir, 'deep-hook.tgz');
  assert.equal(spawnSync('tar', ['-czf', tgz, '-C', dir, 'package']).status, 0);
  return { tgz, built };
}

const verify = ({ tgz, built }, sign) => spawnSync(process.execPath, [VERIFY, '--archive', tgz, '--built', built], { encoding: 'utf8', env: { ...process.env, DEEP_APP_SIGN: sign } });

test('a release signed with a Developer ID refuses a package whose deep-hook is signed ad hoc, naming the file and the identity; an ad-hoc release takes it', { skip: process.platform !== 'darwin' && 'codesign is macOS only' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'release-verify-identity-'));
  try {
    const pkg = adHocPackage(dir);
    const signed = verify(pkg, IDENTITY);
    assert.equal(signed.status, 1, signed.stdout + signed.stderr);
    assert.match(signed.stderr, /bin\/deep-hook is signed ad hoc, not by the release's Developer ID Application: DeepBuild Release \(ABCDE12345\)/);
    const adHoc = verify(pkg, '-');
    assert.equal(adHoc.status, 0, adHoc.stdout + adHoc.stderr);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
