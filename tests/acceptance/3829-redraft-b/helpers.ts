import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const REPO = realpathSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..'));
export const CANVAS = 'skills/deepbuild-canvas/SKILL.md';
export const CEILING = 10_000;
// deadline: a cold cargo build of deep-show with the full set turns a hang into a failure past this
export const BUILD_BOUND = 3_600_000;

export const readCanvasSkill = (): string => readFileSync(join(REPO, CANVAS), 'utf8');

export function kindsSection(text: string): string | undefined {
  const start = text.search(/^## Kinds\b/m);
  if (start < 0) return undefined;
  const next = text.slice(start + 1).search(/^## /m);
  return next < 0 ? text.slice(start) : text.slice(start, start + 1 + next);
}

export const byteCount = (text: string): number => Buffer.byteLength(text, 'utf8');

function builtDeepShow(): string {
  const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
  // deadline: the build only bounds its own run
  const build = spawnSync('cargo', ['build', '--locked', '--quiet', '--bin', 'deep-show', '--no-default-features', '--features', 'full'], { cwd: REPO, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: BUILD_BOUND, killSignal: 'SIGKILL' });
  if (build.status !== 0) throw Error(`BLOCKED: deep-show does not build (exit ${build.status}): ${build.error?.message ?? ''} ${(build.stderr ?? '').slice(-4000)}`);
  return join(process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target'), 'debug', 'deep-show');
}

export async function generatedCanvasSkill(): Promise<string> {
  const show = builtDeepShow();
  const dir = mkdtempSync(join(tmpdir(), 'deep-3829b-dump-'));
  try {
    // deadline: the dump only bounds its own run
    const dumped = spawnSync(show, ['kinds', '--dump', dir], { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 600_000, killSignal: 'SIGKILL' });
    const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
    const [file] = files;
    if (dumped.status !== 0 || files.length !== 1 || file === undefined) throw Error(`BLOCKED: deep-show kinds --dump exits ${dumped.status} and writes ${files.length} dumps: ${(dumped.stderr ?? '').slice(-800)}`);
    const generator = (await import(pathToFileURL(join(REPO, 'scripts/canvas-skill.mjs')).href)) as { canvasSkill: (dump: unknown) => string };
    return generator.canvasSkill(JSON.parse(readFileSync(join(dir, file), 'utf8')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
