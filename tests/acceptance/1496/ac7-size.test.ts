import { spawnSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { cpus, loadavg } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FIXTURES, FONT_DIR, REPO, accepted, arr, graphemes, holdsGrapheme, obj, readFace, run, str, targetDir, useBin } from './helpers.ts';

const text = useBin('deep-text');
const BUDGET = 8_000_000;
const isFontFile = (name: string): boolean => /\.(ttf|otf|ttc|otc|woff2?)$/i.test(name);

function git(args: string[]): string {
  const r = spawnSync('git', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  expect(r.status, `git ${args.join(' ')}: ${r.stderr}`).toBe(0);
  return r.stdout.trim();
}
function mergeBaseFontBytes(): number {
  const base = git(['merge-base', 'HEAD', 'origin/main']);
  return git(['ls-tree', '-l', base, `${FONT_DIR}/`]).split('\n').map((l) => l.split('\t'))
    .filter(([, path]) => path !== undefined && isFontFile(path))
    .reduce((sum, [meta]) => sum + Number(meta!.trim().split(/\s+/)[3]), 0);
}
function scriptsWithoutFace(folder: string, files: string[]): string[] {
  return FIXTURES.filter((f) => {
    const g = graphemes(f.text).find((x) => f.letters.test(x))!;
    return !files.some((file) => holdsGrapheme(readFace(join(folder, file)), g));
  }).map((f) => f.script);
}
const budgetProblems = (added: number): string[] => (added <= BUDGET ? [] : [`the release app's font bytes grew by ${added}, past the ${BUDGET} byte budget`]);

describe('#1496 AC7 added font bytes stay within 8 MB, read from the release app', () => {
  it('AC7 DeepBuild.app from scripts/app-bundle ships a face for each of the seven scripts, and its font files hold at most 8,000,000 bytes more than the merge base\'s', () => {
    const [listed] = run(text(), ['fonts'], [{}]);
    const bundled = arr(accepted(listed!, 'deep-text fonts')['faces'], 'faces').map((v, i) => str(obj(v, `faces[${i}]`)['file'], 'file').split('/').at(-1)!);
    expect(scriptsWithoutFace(join(REPO, FONT_DIR), bundled), 'the bundled faces hold each script').toEqual([]);
    const made = spawnSync(join(REPO, 'scripts', 'app-bundle'), [], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 3 * 3_600_000, env: { ...process.env, CARGO_TARGET_DIR: targetDir() } });
    expect(made.status, `BLOCKED: scripts/app-bundle makes DeepBuild.app: ${(made.stderr ?? '').slice(-2000)}`).toBe(0);
    const fonts = join(made.stdout.trim().split('\n').at(-1)!, 'Contents', 'Resources', 'fonts');
    const shipped = readdirSync(fonts).filter(isFontFile);
    expect(scriptsWithoutFace(fonts, shipped), 'the app ships a face for each script').toEqual([]);
    const bytes = shipped.reduce((sum, f) => sum + statSync(join(fonts, f)).size, 0);
    const base = mergeBaseFontBytes();
    console.log(`READING DeepBuild.app font bytes ${bytes}, merge base ${base}, added ${bytes - base} of ${BUDGET}; load ${loadavg()[0]!.toFixed(2)} on ${cpus().length} cores`);
    expect(budgetProblems(bytes - base)).toEqual([]);
  }, 3 * 3_600_000);

  it('AC7 the budget takes 8,000,000 added bytes and refuses 8,000,001', () => {
    expect(budgetProblems(BUDGET)).toEqual([]);
    expect(budgetProblems(BUDGET + 1)).toHaveLength(1);
  });
});
