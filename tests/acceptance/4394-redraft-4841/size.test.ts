import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  BINARIES, REPO, SHRINK_BYTES, baseSide, binPath, buildOn, copiesShipped, freshDir, headSide, occurrences,
  onceProblems, probeOf, readingContext, shrinkProblems, strippedSize, targetDir, workDir, type Side,
} from '../4394/helpers.ts';
import { facesEitherSide, facesOf, facesShippedNow, sideFaceFiles, sideFontFolder } from './helpers.ts';

let head: Side;
let base: Side;
const sizes: { bin: string; base: number; head: number }[] = [];
let anyFace = new Map<string, Buffer>();
let shippedNow = new Map<string, Buffer>();
let atBase = new Map<string, Buffer>();

beforeAll(() => {
  head = headSide();
  base = baseSide();
  buildOn(head, [...BINARIES]);
  buildOn(base, [...BINARIES]);
  anyFace = facesEitherSide(head, base);
  shippedNow = facesShippedNow(head, base);
  atBase = facesOf(base);
  console.log(`READING faces: ${atBase.size} at the merge base (${[...atBase.keys()].join(', ')}), ${shippedNow.size} at head (${[...shippedNow.keys()].join(', ')})`);
  for (const { bin } of BINARIES) sizes.push({ bin, base: strippedSize(binPath(base, bin)), head: strippedSize(binPath(head, bin)) });
  console.log(`READING stripped sizes (base ${base.commit.slice(0, 9)} -> head ${head.commit.slice(0, 9)}): ${sizes.map((s) => `${s.bin} ${s.base} -> ${s.head} (${s.base - s.head} smaller)`).join('; ')}`);
}, 4 * 3_600_000);

function stripInto(dir: string, exe: string, name: string): string {
  const out = join(dir, name);
  expect(spawnSync('strip', ['-o', out, exe]).status, `strip ${exe}`).toBe(0);
  return out;
}

describe('#4394 AC1 every Rust binary linking deep-text shrinks by at least 13 MB stripped, and the bundle ships each font file once', () => {
  it('AC1 deep-app, deep-show, deep-replica and deep-canvas-render are each at least 13,000,000 bytes smaller stripped than at the merge base', () => {
    expect(sizes.map((s) => s.bin)).toEqual(BINARIES.map((b) => b.bin));
    expect(shrinkProblems(sizes)).toEqual([]);
  });

  it('AC1 the size check refuses the merge base measured against itself and a binary 12.9 MB smaller', () => {
    expect(shrinkProblems(sizes.map((s) => ({ bin: s.bin, base: s.base, head: s.base })))).toHaveLength(BINARIES.length);
    expect(shrinkProblems([{ bin: 'deep-app', base: 200_000_000, head: 200_000_000 - SHRINK_BYTES + 100_000 }])).toHaveLength(1);
    expect(shrinkProblems([{ bin: 'deep-app', base: 200_000_000, head: 200_000_000 - SHRINK_BYTES }])).toEqual([]);
  });

  it('AC1 none of the four stripped binaries holds the bytes of any bundled face, at head or at the merge base', () => {
    const dir = freshDir('stripped');
    const inside: string[] = [];
    for (const { bin } of BINARIES) {
      const bytes = readFileSync(stripInto(dir, binPath(head, bin), bin));
      for (const [file, font] of anyFace) if (occurrences(bytes, probeOf(font)) > 0) inside.push(`${file} in ${bin}`);
    }
    rmSync(dir, { recursive: true, force: true });
    expect(inside).toEqual([]);
  });

  it('AC1 DeepBuild.app from scripts/app-bundle ships every one of head\'s font files exactly once, as Contents/Resources/fonts/<file>, and its zip size is recorded', () => {
    const made = spawnSync(join(REPO, 'scripts', 'app-bundle'), [], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 3 * 3_600_000, env: { ...process.env, CARGO_TARGET_DIR: targetDir() } });
    expect(made.status, `BLOCKED: scripts/app-bundle makes DeepBuild.app: ${made.stderr?.slice(-2000)}`).toBe(0);
    const app = made.stdout.trim().split('\n').at(-1)!;
    expect(existsSync(join(app, 'Contents', 'MacOS', 'deep-app')), `${app} holds deep-app`).toBe(true);
    expect(shippedNow.size, 'head ships bundled faces').toBeGreaterThan(0);
    const shipped = copiesShipped(app, shippedNow);
    const zip = join(workDir(), 'DeepBuild-4394.zip');
    rmSync(zip, { force: true });
    const zipped = spawnSync('ditto', ['-c', '-k', '--norsrc', '--keepParent', app, zip], { encoding: 'utf8' });
    const ctx = readingContext();
    console.log(`READING DeepBuild.app zip (ditto -c -k, as scripts/release.mjs zips it): ${zipped.status === 0 ? statSync(zip).size : 'unreadable'} bytes; the 8 MB compressed figure is recorded, not judged (owner ruling 2026-12-03); load ${ctx.load.toFixed(2)} on ${ctx.cores} cores`);
    rmSync(zip, { force: true });
    expect(onceProblems(shipped)).toEqual([]);
    for (const s of shipped) expect(s.copies, `${s.file} is the pack's own file`).toEqual([join(app, 'Contents', 'Resources', 'fonts', s.file)]);
  }, 3 * 3_600_000);

  it('AC1 the once check refuses the merge base\'s deep-app beside a fonts folder, which ships every face twice, and a folder missing a face', () => {
    const dir = freshDir('twin-bundle');
    mkdirSync(join(dir, 'Contents', 'MacOS'), { recursive: true });
    mkdirSync(join(dir, 'Contents', 'Resources', 'fonts'), { recursive: true });
    stripInto(join(dir, 'Contents', 'MacOS'), binPath(base, 'deep-app'), 'deep-app');
    for (const f of sideFaceFiles(base)) copyFileSync(join(sideFontFolder(base), f), join(dir, 'Contents', 'Resources', 'fonts', f));
    const twice = onceProblems(copiesShipped(dir, atBase));
    rmSync(join(dir, 'Contents', 'MacOS'), { recursive: true, force: true });
    rmSync(join(dir, 'Contents', 'Resources', 'fonts', 'NotoEmoji-Regular.ttf'));
    const missing = onceProblems(copiesShipped(dir, atBase));
    rmSync(dir, { recursive: true, force: true });
    expect(twice, 'every face ships twice: compiled in and in the folder').toHaveLength(atBase.size);
    expect(missing).toEqual([expect.stringMatching(/^NotoEmoji-Regular\.ttf ships 0 times/)]);
  });
});
