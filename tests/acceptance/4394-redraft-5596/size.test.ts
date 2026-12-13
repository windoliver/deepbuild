import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { REPO, SHRINK, TARGET, blocked, cargo, exe, filesUnder, holds, inventory, sha256 } from './helpers.ts';

const BINARIES = [['deep-app', 'deep-app'], ['deep-show', 'deep-show'], ['deep-replica', 'deep-replica'], ['deep-marks-render', 'deep-canvas-render']] as const;
const made: string[] = [];
const scratch = (): string => { const dir = mkdtempSync(join(tmpdir(), 'deep-4394-size-')); made.push(dir); return dir; };
afterAll(() => { for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true }); });

it('#4394.b021192b every release binary linking deep-text, stripped, holds no bundled face, so each is at least 13 MB under the same build with every face compiled in', () => {
  const faces = inventory();
  const error = cargo(['build', '--release', '--locked', ...BINARIES.flatMap(([pkg, bin]) => ['-p', pkg, '--bin', bin])]);
  if (error) blocked(error);
  const dir = scratch();
  const rows = BINARIES.map(([pkg, bin]) => {
    const copy = join(dir, exe(bin));
    copyFileSync(join(TARGET, 'release', exe(bin)), copy);
    const stripped = spawnSync('strip', [copy], { encoding: 'utf8', timeout: 600_000 });
    if (stripped.status !== 0) blocked(`strip ${bin} failed: ${(stripped.stderr || String(stripped.error ?? '')).slice(-800)}`);
    const data = readFileSync(copy);
    const inside = faces.filter((f) => holds(data, f));
    const shrink = faces.filter((f) => !inside.includes(f)).reduce((n, f) => n + f.bytes.length, 0);
    console.log(`READING ${pkg} ${bin}: stripped ${data.length} bytes; the same build with every bundled face compiled in ${data.length + shrink} bytes; shrink ${shrink} bytes; faces inside: ${inside.map((f) => f.file).join(', ') || 'none'}`);
    return { bin, inside: inside.map((f) => f.file), shrink };
  });
  expect(rows.filter((r) => r.shrink < SHRINK).map((r) => `${r.bin} holds ${r.inside.join(', ')} and is only ${r.shrink} bytes under the build with every face compiled in`)).toEqual([]);
}, 4 * 3_600_000);

it('#4394.b021192b the release DeepBuild.app ships each bundled face exactly once, as a file or inside a program, and its zipped size is recorded', () => {
  if (process.platform !== 'darwin') expect.fail(`INCONCLUSIVE: the release bundle is DeepBuild.app, built on macOS; this is ${process.platform}; this is not a pass`);
  const faces = inventory();
  const built = spawnSync('npm', ['run', 'build', '--workspaces', '--if-present'], { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 2 * 3_600_000 });
  if (built.status !== 0) blocked(`npm run build --workspaces failed: ${(built.stderr || String(built.error ?? '')).slice(-2000)}`);
  const dir = scratch();
  const runtime = join(dir, 'runtime');
  const laid = spawnSync(process.execPath, [join(REPO, 'scripts', 'app-runtime.mjs'), '--out', runtime], { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 4 * 3_600_000 });
  if (laid.status !== 0) blocked(`scripts/app-runtime.mjs didn't lay out the runtime folder: ${(laid.stderr || String(laid.error ?? '')).slice(-2000)}`);
  const bundled = spawnSync(join(REPO, 'scripts', 'app-bundle'), [runtime], { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 4 * 3_600_000, env: { ...process.env, DEEP_APP_PROFILE: 'release' } });
  const bundle = bundled.stdout?.trim().split('\n').at(-1);
  if (bundled.status !== 0 || !bundle) blocked(`scripts/app-bundle didn't make DeepBuild.app: ${(bundled.stderr || String(bundled.error ?? '')).slice(-2000)}`);
  const app = join(dir, 'DeepBuild.app');
  cpSync(bundle, app, { recursive: true, verbatimSymlinks: true });
  const where = new Map(faces.map((f) => [f.file, [] as string[]]));
  for (const path of filesUnder(app)) {
    const data = readFileSync(path);
    const digest = sha256(data);
    for (const f of faces) if (digest === f.sha256 || holds(data, f)) where.get(f.file)!.push(relative(app, path));
  }
  const zip = join(dir, 'DeepBuild.zip');
  const zipped = spawnSync('ditto', ['-c', '-k', '--norsrc', '--keepParent', app, zip], { encoding: 'utf8', timeout: 3_600_000 });
  if (zipped.status !== 0) blocked(`ditto didn't zip DeepBuild.app: ${zipped.stderr}`);
  const fontBytes = faces.reduce((n, f) => n + f.bytes.length, 0);
  console.log(`READING DeepBuild.app zipped ${statSync(zip).size} bytes; its ${faces.length} bundled faces ${fontBytes} bytes unzipped`);
  expect(faces.map((f) => ({ face: f.file, shipped: where.get(f.file)! })).filter((r) => r.shipped.length !== 1)).toEqual([]);
}, 8 * 3_600_000);
