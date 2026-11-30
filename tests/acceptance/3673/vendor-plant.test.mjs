import assert from 'node:assert/strict';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { CAP, REPO, node, shown, tempDir } from './helpers.mjs';

const CRATE = 'vendor/symphonia-codec-vorbis';
const FILE = `${CRATE}/src/lib.rs`;
const TABLE = 'vendor/gpui-pre-apple/upstream/README.md';
const SCRIPT = join(REPO, 'scripts/vendor-rebase.mjs');

test('#3673.4f9efc43 a planted unmarked hunk in a vendored file fails vendor-rebase check, naming the file and the line', { timeout: CAP }, async () => {
  const cwd = tempDir('vendor');
  cpSync(join(REPO, CRATE), join(cwd, CRATE), { recursive: true, filter: (from) => !/\/(?:upstream|target)(?:\/|$)/.test(from.slice(join(REPO, CRATE).length)) });
  mkdirSync(join(cwd, dirname(TABLE)), { recursive: true });
  cpSync(join(REPO, TABLE), join(cwd, TABLE));
  const version = /^\[package\][^[]*?^version = "([^"]+)"/ms.exec(readFileSync(join(REPO, CRATE, 'Cargo.toml'), 'utf8'))?.[1];
  assert.ok(version, `${CRATE}/Cargo.toml names no package version`);
  const releases = tempDir('releases');
  cpSync(join(cwd, CRATE), join(releases, `symphonia-codec-vorbis-${version}`), { recursive: true });
  const env = { DEEP_VENDOR_RELEASES: releases };
  const mine = (out) => out.split('\n').filter((line) => line.includes(`${FILE}:`));
  const control = await node([SCRIPT, 'check'], { cwd, env });
  assert.deepEqual(mine(control.stdout), [], `the check already names ${FILE} with nothing planted, so the plant below proves nothing\n${shown(control)}`);
  const lines = readFileSync(join(cwd, FILE), 'utf8').split('\n');
  writeFileSync(join(cwd, FILE), [lines[0], 'const PLANTED_3673: u8 = 0;', ...lines.slice(1)].join('\n'));
  const planted = await node([SCRIPT, 'check'], { cwd, env });
  assert.match(planted.stdout, new RegExp(`^FAIL ${FILE.replaceAll('.', '\\.')}:2: a carried hunk with no mark`, 'm'), `the unmarked hunk planted at ${FILE}:2 was not named\n${shown(planted)}`);
  assert.equal(planted.code, 1, shown(planted));
});
