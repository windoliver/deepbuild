import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const LEFT_OUT = ['docs/', 'tests/', 'vendor/', 'reports/', 'packages/', 'spikes/', 'benchmarks/', 'brand/'];
const REFERENCE_MODELS = ['Mac15,7', 'Mac15,12', 'Mac17,10', 'Mac18,1'];
export const VIEW = [1920, 1080];
export const BYTES_SAVED_BY_ONE_MOVE = VIEW[0] * VIEW[1] * (16 - 8);
export const DEVICE_SLACK = 2 * 1024 * 1024;

export const TWELVE = [
  { file: 'crates/deep-groups-render/src/groups.rs', line: 162, reasoned: true },
  { file: 'crates/deep-scene3d-render/src/status.rs', line: 31, reasoned: true },
  { file: 'crates/deep-scene3d-render/src/water.rs', line: 55 },
  { file: 'crates/deep-scene3d-render/src/water.rs', line: 59 },
  { file: 'crates/deep-scene3d-render/src/shafts.rs', line: 16 },
  { file: 'crates/deep-scene3d-render/src/motion.rs', line: 18 },
  { file: 'crates/deep-scene3d-render/src/motion.rs', line: 19 },
  { file: 'crates/deep-effects-render/src/drawn.rs', line: 275 },
  { file: 'crates/deep-scene3d-render/src/tone.rs', line: 36 },
  { file: 'crates/deep-scene3d-render/src/grids.rs', line: 120 },
  { file: 'crates/deep-effects-render/src/docops/methods.rs', line: 459 },
  { file: 'crates/deep-scene3d-render/src/print.rs', line: 16 },
];

export function inconclusive(reason) {
  assert.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}

export function mergeBase() {
  return execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' }).trim();
}

function treeFiles() {
  return execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 28 })
    .split('\0').filter((f) => f && !LEFT_OUT.some((dir) => f.startsWith(dir)));
}

export function copyTree() {
  const dest = mkdtempSync(join(tmpdir(), 'deep-4819-tree-'));
  for (const file of treeFiles()) {
    mkdirSync(dirname(join(dest, file)), { recursive: true });
    try { copyFileSync(join(REPO, file), join(dest, file)); } catch {}
  }
  return dest;
}

export function swapInBaseCrates(dest, rev) {
  rmSync(join(dest, 'crates'), { recursive: true, force: true });
  const archive = spawnSync('git', ['archive', '--format=tar', rev, 'crates'], { cwd: REPO, maxBuffer: 1 << 30 });
  assert.equal(archive.status, 0, `git archive ${rev} crates: ${archive.stderr}`);
  const tar = spawnSync('tar', ['-x', '-C', dest], { input: archive.stdout, maxBuffer: 1 << 26 });
  assert.equal(tar.status, 0, `the merge base's crates/ unpack: ${tar.stderr}`);
}

export async function findWidthCheck(root) {
  const { checks } = await import(pathToFileURL(join(root, 'scripts', 'lanes.mjs')).href);
  const lint = checks.find((c) => c.name === 'lint');
  const found = lint.commands.filter(([, script]) => /^scripts\/.+\.mjs$/.test(script ?? '')
    && /32Float|32float/.test(readFileSync(join(root, script), 'utf8')));
  assert.equal(found.length, 1, `exactly one node command of the lint lane reads four-32-bit-float target formats; found ${JSON.stringify(found.map((c) => c.slice(1)))}`);
  return found[0].slice(1);
}

export function runCheck(root, command) {
  const run = spawnSync(process.execPath, command, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26, timeout: 300_000 });
  assert.equal(run.error, undefined, `node ${command.join(' ')} runs: ${run.error?.message}`);
  return { status: run.status, out: `${run.stdout}\n${run.stderr}` };
}

export function plantTarget(root, format) {
  const file = 'crates/deep-scene3d-render/src/planted_wide.rs';
  writeFileSync(join(root, file), `use wgpu::TextureFormat;\n\npub const PLANTED: TextureFormat = TextureFormat::${format};\n`);
  return { file, line: 3 };
}

export function namesLine(out, file, line) {
  return out.split('\n').some((l) => new RegExp(`${file.replace(/[.]/g, '\\.')}:${line}(?!\\d)`).test(l));
}

export function linesNaming(out, file) {
  return out.split('\n').filter((l) => l.includes(`${file}:`));
}

const wideCount = (text) => (text.match(/\bRgba32Float\b/g) ?? []).length;

export function movedTargets(base) {
  const files = [...new Set(TWELVE.map((t) => t.file))];
  return files.flatMap((file) => {
    const before = wideCount(execFileSync('git', ['show', `${base}:${file}`], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 26 }));
    let now = 0;
    try { now = wideCount(readFileSync(join(REPO, file), 'utf8')); } catch {}
    return Array.from({ length: Math.max(0, before - now) }, () => file);
  });
}

export function passRowFor(file) {
  const table = JSON.parse(readFileSync(join(REPO, 'crates/deep-gpu-layer/fixtures/passes.json'), 'utf8'));
  const stem = file.replace(/\.(rs|wgsl)$/, '');
  return (table.passes ?? []).find((row) => row.file === file || row.file.replace(/\.(rs|wgsl)$/, '') === stem);
}

export function requireMetal() {
  if (process.platform !== 'darwin') inconclusive(`pass fixtures and device bytes are read on macOS's Metal device; this is ${process.platform}`);
}

export function requireReferenceMac() {
  requireMetal();
  let model = null;
  try { model = execFileSync('sysctl', ['-n', 'hw.model'], { encoding: 'utf8' }).trim(); } catch {}
  if (!REFERENCE_MODELS.includes(model)) inconclusive(`not a reference Mac (${REFERENCE_MODELS.join(', ')}): hw.model is ${model}`);
}

export function buildDeepGpu(checkout, targetDir) {
  const args = ['build', '--locked', '--bin', 'deep-gpu', '--features', 'test-meter', '--target-dir', targetDir];
  const built = spawnSync('sh', ['scripts/lease', 'cargo', ...args], {
    cwd: checkout, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 6 * 3_600_000,
    env: { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' },
  });
  assert.equal(built.status, 0, `cargo ${args.join(' ')} builds in ${checkout === REPO ? 'the tree' : 'the merge base'}: ${(built.stderr ?? '').slice(-3000)}`);
  const bin = join(mkdtempSync(join(tmpdir(), 'deep-4819-bin-')), 'deep-gpu');
  copyFileSync(join(targetDir, 'debug', 'deep-gpu'), bin);
  return bin;
}

export function mergeBaseCheckout(base) {
  const dir = mkdtempSync(join(tmpdir(), 'deep-4819-base-'));
  execFileSync('git', ['worktree', 'add', '--detach', dir, base], { cwd: REPO, stdio: 'ignore' });
  return dir;
}

export function dropCheckout(dir) {
  spawnSync('git', ['worktree', 'remove', '--force', dir], { cwd: REPO });
  rmSync(dir, { recursive: true, force: true });
}

export function callDeepGpu(bin, calls, planted) {
  const out = mkdtempSync(join(tmpdir(), 'deep-4819-out-'));
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const run = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 1_800_000, killSignal: 'SIGKILL' });
  rmSync(out, { recursive: true, force: true });
  assert.equal(run.status, 0, `deep-gpu ${args.join(' ')} exits 0: ${(run.stdout ?? '').slice(0, 1500)} ${(run.stderr ?? '').slice(-2000)}`);
  const answer = JSON.parse(run.stdout.trim().split('\n').pop());
  assert.equal(answer.ok, true, `deep-gpu ${args.join(' ')} accepts the calls: ${JSON.stringify(answer).slice(0, 1500)}`);
  for (const reply of answer.replies) if (reply.code === 'unsupported_platform') inconclusive('deep-gpu reports unsupported_platform');
  return answer.replies;
}

export function showpieceDoc(dir) {
  const items = {
    cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'perspective', target: [0, 0, 0], orbit: { azimuth: 30, elevation: 35, distance: 14 }, fov: 40 } },
  };
  for (let i = 0; i < 4; i++) {
    items[`box-${i}`] = {
      id: `box-${i}`, kind: 'mark.box@1', name: `Box ${i}`, order: `b${String(i).padStart(3, '0')}`,
      params: { size: [1, 1, 1], paint: { fill: { role: 'accent' } } }, at: { pos: [i * 2.5 - 3.75, 0.5, 0] },
    };
  }
  const doc = {
    format: 1, profile: 'scene', title: 'Every shipped pass', description: 'A showpiece at 1,920 x 1,080: a #4819 acceptance fixture.',
    size: VIEW, camera: 'cam', requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' }, transport: { span: '60s' }, items,
  };
  const path = join(dir, 'showpiece.json');
  writeFileSync(path, JSON.stringify(doc));
  return path;
}

export function look() {
  return JSON.parse(readFileSync(join(HERE, 'fixtures', 'look.json'), 'utf8'));
}
