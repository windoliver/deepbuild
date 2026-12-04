import { spawnSync } from 'node:child_process';
import { constants, copyFileSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const AC1 = 'AC1 #4370.9f40e638';
const CRATES = ['vello_cpu', 'vello_common', 'glam', 'png', 'zune-jpeg', 'gif'];
const PLANTED = { glam: '0.24.2', png: '0.16.8' };

function versionsIn(lock) {
  const found = new Map(CRATES.map((c) => [c, []]));
  for (const block of lock.split(/^\[\[package\]\]$/m)) {
    const name = /^name = "([^"]+)"$/m.exec(block)?.[1];
    const version = /^version = "([^"]+)"$/m.exec(block)?.[1];
    if (found.has(name) && version) found.get(name).push(version);
  }
  return found;
}

function reported(lock) {
  return new Map([...versionsIn(lock)].filter(([, v]) => v.length !== 1).map(([c, v]) => [c, v.length]));
}

function notOnce(lock) {
  return [...versionsIn(lock)].filter(([, v]) => v.length !== 1).map(([c, v]) => `${c}: ${v.length ? v.join(', ') : 'missing'}`);
}

function plantSecond(lock, crate) {
  const block = lock.split(/^(?=\[\[package\]\]$)/m).find((b) => new RegExp(`^name = "${crate}"$`, 'm').test(b));
  assert.ok(block, `INCONCLUSIVE: the real Cargo.lock holds no ${crate} to plant a second version beside`);
  const second = block.replace(/^version = "[^"]+"$/m, `version = "${PLANTED[crate]}"`).replace(/^checksum = .*\n/m, '');
  return lock.replace(block, `${block}${second.endsWith('\n\n') ? second : `${second}\n`}`);
}

const realLock = () => readFileSync(join(REPO, 'Cargo.lock'), 'utf8');

function named(line, crate) {
  return new RegExp(`(?<![\\w-])${crate}(?![\\w-])`).test(line);
}

let copy = '';
function checkout() {
  if (copy) return copy;
  copy = mkdtempSync(join(tmpdir(), 'deep-4370-ac1-'));
  const listed = spawnSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  assert.equal(listed.status, 0, `INCONCLUSIVE: git ls-files failed: ${listed.stderr}`);
  for (const file of listed.stdout.split('\0').filter(Boolean)) {
    mkdirSync(dirname(join(copy, file)), { recursive: true });
    const stat = lstatSync(join(REPO, file), { throwIfNoEntry: false });
    if (stat?.isSymbolicLink()) symlinkSync(readlinkSync(join(REPO, file)), join(copy, file));
    else if (stat?.isFile()) copyFileSync(join(REPO, file), join(copy, file), constants.COPYFILE_FICLONE);
  }
  for (const args of [['init', '-q'], ['add', '-A']]) {
    const r = spawnSync('git', args, { cwd: copy, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    assert.equal(r.status, 0, `INCONCLUSIVE: git ${args.join(' ')} in the copy failed: ${r.stderr}`);
  }
  return copy;
}
after(() => { if (copy) rmSync(copy, { recursive: true, force: true }); });

function singleVersionLines(lock) {
  const root = checkout();
  writeFileSync(join(root, 'Cargo.lock'), lock);
  const run = spawnSync(process.execPath, [join(root, 'scripts', 'repo-rules.mjs')], { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 600_000 });
  assert.ok(!run.error, `INCONCLUSIVE: repo-rules.mjs could not run: ${run.error?.message}`);
  return run.stdout.split('\n').filter((l) => /^[A-Z]+ single-version: /.test(l));
}

describe(`${AC1} root Cargo.lock holds one version each of vello_cpu, vello_common, glam, png, zune-jpeg and gif`, () => {
  it(`${AC1} each of the six crates is in root Cargo.lock at exactly one version`, () => {
    assert.deepEqual(notOnce(realLock()), [], `${AC1}: crates not at exactly one version in root Cargo.lock`);
  });

  it(`${AC1} the lockfile judge, given the real lockfile with a second glam or a second png planted, names exactly that crate`, () => {
    const real = realLock();
    for (const crate of ['glam', 'png']) {
      const before = reported(real);
      const planted = reported(plantSecond(real, crate));
      const changed = CRATES.filter((c) => planted.get(c) !== before.get(c));
      assert.deepEqual(changed, [crate], `${AC1}: with a second ${crate} planted, the judge's report changes for ${crate} and only it`);
      assert.equal(planted.get(crate), (before.get(crate) ?? 1) + 1, `${AC1}: the judge counts the planted ${crate} as one more version`);
    }
  });
});

describe(`${AC1} node scripts/repo-rules.mjs fails when a second version of one of the six re-enters root Cargo.lock`, () => {
  it(`${AC1} repo-rules prints PASS single-version on the real lockfile and FAIL single-version naming exactly glam, then exactly png, on a copy with that crate's second version planted`, () => {
    const real = realLock();
    const honest = singleVersionLines(real);
    assert.ok(honest.length > 0, `${AC1}: repo-rules.mjs prints a single-version line (README: the check); it printed none`);
    assert.deepEqual(honest.filter((l) => !l.startsWith('PASS ')), [], `${AC1}: on the real lockfile the single-version check passes`);
    for (const crate of ['glam', 'png']) {
      const lines = singleVersionLines(plantSecond(real, crate));
      const fails = lines.filter((l) => l.startsWith('FAIL '));
      assert.ok(fails.length > 0, `${AC1}: with a second ${crate} planted, repo-rules prints FAIL single-version; it printed ${JSON.stringify(lines)}`);
      assert.ok(fails.some((l) => named(l, crate)), `${AC1}: a FAIL single-version line names ${crate}: ${JSON.stringify(fails)}`);
      const others = CRATES.filter((c) => c !== crate && fails.some((l) => named(l, c)));
      assert.deepEqual(others, [], `${AC1}: with only ${crate} planted, no FAIL single-version line names another of the six`);
    }
  });
});
