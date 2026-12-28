import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { REPO, TIMEOUT, accepted, line, needsMac, num, page, run, scratch, useBin, type Label } from './helpers.ts';

const AC7 = '#1497.9dea4b1e (AC7)';
const bin = useBin('deep-canvas-render');
const dir = scratch('ac7');
const LABELS: Label[] = Array.from({ length: 200 }, (_, i) => ({
  id: `label-${i + 1}`, text: `Label ${i + 1}`,
  pos: [8 + (i % 10) * 80 + ((i * 37) % 100) / 100, 6 + Math.floor(i / 10) * 20 + ((i * 61) % 100) / 100],
}));
const PAGE = page('page-1497', [820, 420], LABELS);

function useMergeBaseBin(): () => { rev: string; bin: string } {
  let error = '';
  let found = { rev: '', bin: '' };
  beforeAll(() => {
    const base = spawnSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' });
    const rev = base.stdout.trim();
    if (base.status !== 0 || !rev) { error = `git merge-base HEAD origin/main gave no commit: ${base.stderr}`; return; }
    const target = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
    const own = join(target, 'acceptance-1497-base');
    const src = join(own, `src-${rev.slice(0, 12)}`);
    if (!existsSync(join(src, '.exported'))) {
      rmSync(src, { recursive: true, force: true });
      mkdirSync(src, { recursive: true });
      const tar = `${src}.tar`;
      const a = spawnSync('git', ['archive', '--format=tar', '-o', tar, rev], { cwd: REPO, encoding: 'utf8' });
      const x = a.status === 0 ? spawnSync('tar', ['-xf', tar, '-C', src], { encoding: 'utf8' }) : a;
      rmSync(tar, { force: true });
      if (x.status !== 0) { error = `exporting the merge base ${rev} failed: ${x.stderr}`; return; }
      writeFileSync(join(src, '.exported'), rev);
    }
    const env = { ...process.env, CARGO_TARGET_DIR: join(own, 'target'), CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
    const b = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-canvas-render'], { cwd: src, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env });
    if (b.status !== 0) { error = `cargo build --locked --bin deep-canvas-render at the merge base ${rev} failed: ${(b.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download/.test(l)).join('\n').slice(-4000)}`; return; }
    found = { rev, bin: join(own, 'target', 'debug', 'deep-canvas-render') };
  }, 4 * TIMEOUT);
  return () => {
    expect(error, 'the merge base exports and its deep-canvas-render builds').toBe('');
    return found;
  };
}

const base = useMergeBaseBin();

function rasterizedBy(binary: string, what: string): number {
  const [answer] = run(binary, ['render'], [line(dir, PAGE, 1)]);
  const n = num(accepted(answer!, what)['rasterized'], `${what}: rasterized`);
  expect(Number.isInteger(n) && n > 0, `${what}: rasterized is a count of glyphs, got ${n}`).toBe(true);
  return n;
}

describe(`${AC7} still text rasterizes one vertical phase a glyph`, () => {
  it(`${AC7} a still page of 200 labels at fractional origins rasterizes fewer atlas entries in the live frame at scale 1 than on the merge base, the report giving both counts`, () => {
    needsMac();
    const merge = base();
    const now = rasterizedBy(bin(), 'render of the page in the checkout');
    const before = rasterizedBy(merge.bin, `render of the page at the merge base ${merge.rev.slice(0, 12)}`);
    console.log(`${AC7}: the page of 200 still labels rasterizes ${now} atlas entries in the checkout and ${before} at the merge base ${merge.rev.slice(0, 12)}`);
    expect(now, `atlas entries: ${now} in the checkout, ${before} at the merge base ${merge.rev.slice(0, 12)}`).toBeLessThan(before);
  }, TIMEOUT);
});
