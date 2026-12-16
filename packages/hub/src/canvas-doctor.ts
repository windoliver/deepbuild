// `deep doctor`'s canvas items (#140; canvas primitives: Seam and backend): the GPU adapter with its tier's feature
// table, as the GPU seam's macOS backend opened it; a fixture rendered headless with Vello CPU and compared with its
// golden; and the canvas verdict they make. The verdict is healthy only once the fixture rendered within its golden,
// unhealthy when the render failed or missed it, and unverified, never healthy, when the render didn't run. They run
// the checkout's builds of the canvas binaries, as the hub's canvas side does. DEEP_DOCTOR_CANVAS_FAULT is a fault
// fixture only tests set: `render_fails` sends the render where it can't write, as on a Mac whose headless rendering
// is broken, and `render_skipped` skips it.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Item } from './doctor-item.js';
import { activePlant } from './plant.js';
import { rootOf } from './paths.js';
import { isRecord as isObj } from '@deepbuild/contracts';

type Obj = Record<string, unknown>;
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const FIXTURE = fileURLToPath(new URL('../fixtures/canvas-doctor.json', import.meta.url));
const AGENT = 'deepbuild';

/** The checkout's build of a canvas binary, the newer of release and debug. */
function built(target: string, bin: string): string | undefined {
  const found = ['release', 'debug'].map((p) => join(target, p, process.platform === 'win32' ? `${bin}.exe` : bin)).filter((p) => existsSync(p));
  return found.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
}

async function recordHoldsDocPatched(root: string): Promise<boolean> {
  try {
    const ledger = rootOf(root).ledger;
    if (!existsSync(ledger)) return false;
    const { default: Database } = await import('better-sqlite3');
    const db = new Database(ledger, { readonly: true, fileMustExist: true });
    try {
      return db.prepare("SELECT 1 FROM events WHERE kind = 'doc.patched' LIMIT 1").get() !== undefined;
    } finally {
      db.close();
    }
  } catch {
    return false;
  }
}

const notCheckedUntilBuilt = (name: string, bin: string): Item => ({
  item: name, agent: AGENT, code: 'not_checked', level: 'skip',
  evidence: `no ${bin} is built, and nothing here has used the canvas yet: setup builds no canvas binary`,
  fix: `Run \`cargo build --locked --bin ${bin}\`, then \`deep doctor\` again.`,
});

/** One JSON line in, the binary's first answer line out, with a 60 s cap. */
function answer(bin: string, args: string[], line: unknown): Promise<{ answer: Obj | undefined; exit: number | null; err: string }> {
  return new Promise((done) => {
    const child = execFile(bin, args, { timeout: 60_000, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }, (error, out, err) => {
      let parsed: Obj | undefined;
      try { parsed = JSON.parse(String(out).split('\n')[0] ?? '') as Obj; } catch { parsed = undefined; }
      done({ answer: parsed, exit: error ? (typeof error.code === 'number' ? error.code : null) : 0, err: String(err) });
    });
    child.stdin?.end(`${JSON.stringify(line)}\n`);
  });
}

const label = (feature: string): string => feature.replaceAll('_', ' ');

/** canvas.gpu: the adapter, its tier and each feature of the tier's table, granted or absent. */
async function gpuItem(target: string, inUse: boolean): Promise<Item> {
  const item = (code: Item['code'], level: Item['level'], evidence: string, fix: string): Item => ({ item: 'canvas.gpu', agent: AGENT, code, level, evidence, fix });
  const bin = built(target, 'deep-gpu');
  if (!bin && !inUse) return notCheckedUntilBuilt('canvas.gpu', 'deep-gpu');
  if (!bin) return item('binary_missing', 'fail', `no deep-gpu is built under ${target}`, 'Run `cargo build --locked --bin deep-gpu`, then `deep doctor` again.');
  const out = mkdtempSync(join(tmpdir(), 'deep-doctor-gpu-'));
  try {
    const r = await answer(bin, ['run'], { out, calls: [{ call: 'adapter' }] });
    if (r.answer?.code === 'missing_feature') {
      return item('gpu_unsupported', 'fail', `the GPU seam refused ${String(r.answer.adapter)}: it lacks ${JSON.stringify(r.answer.missing)}, which the tier's table requires`, 'Run the canvas on a Mac whose GPU grants those features; run `deep-gpu run` with {"call": "adapter"} to read the table.');
    }
    const reply = Array.isArray(r.answer?.replies) ? r.answer.replies[0] : undefined;
    if (!isObj(reply) || !Array.isArray(reply.table) || !isObj(reply.adapter)) {
      return item('render_failed', 'fail', `deep-gpu answered no adapter (exit ${r.exit}): ${JSON.stringify(r.answer ?? r.err).slice(0, 400)}`, 'Run `cargo build --locked --bin deep-gpu`, then `deep doctor` again.');
    }
    const granted = new Set(Array.isArray(reply.granted) ? reply.granted.map(String) : []);
    const rows = reply.table.filter(isObj).map((r) => `${label(String(r.feature))} ${granted.has(String(r.feature)) ? 'granted' : 'absent'}${r.required ? ' (required)' : ''}`);
    const seam = isObj(reply.seam) ? `${String(reply.seam.name)} ${String(reply.seam.version)}` : 'the GPU seam';
    const extra = [
      `ray queries ${reply.ray_query === true ? 'reported' : 'absent'} (no path of this tier uses them before R6)`,
      `MSAA sample counts ${Array.isArray(reply.msaa) ? reply.msaa.join(', ') : 'unread'}`,
    ];
    return item('healthy', 'ok', `${String(reply.adapter.name)} through ${seam}, tier ${String(reply.tier)}: ${[...rows, ...extra].join('; ')}`, 'Nothing to do.');
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

/** canvas.headless: the fixture rendered headless with Vello CPU, its PNG against its golden. */
async function headlessItem(target: string, inUse: boolean, fault: string | undefined): Promise<Item> {
  const item = (code: Item['code'], level: Item['level'], evidence: string, fix: string): Item => ({ item: 'canvas.headless', agent: AGENT, code, level, evidence, fix });
  if (fault === 'render_skipped') return item('not_checked', 'skip', 'unverified: the headless render was skipped, so nothing says the canvas draws', 'Run `deep doctor` again without skipping the render.');
  const fixture = JSON.parse(readFileSync(FIXTURE, 'utf8')) as { doc: Obj; look: Obj; golden: { png_sha256: string } };
  const bin = built(target, 'deep-canvas-render');
  if (!bin && !inUse) return notCheckedUntilBuilt('canvas.headless', 'deep-canvas-render');
  if (!bin) return item('render_failed', 'fail', `no deep-canvas-render is built under ${target}, so nothing can render headless`, 'Run `cargo build --locked --bin deep-canvas-render`, then `deep doctor` again.');
  const dir = mkdtempSync(join(tmpdir(), 'deep-doctor-canvas-'));
  try {
    const png = fault === 'render_fails' ? join(dir, 'missing', 'fixture.png') : join(dir, 'fixture.png');
    const r = await answer(bin, ['raster'], { out: png, doc: fixture.doc, look: fixture.look, t: 0 });
    const rebuild = 'Run `cargo build --locked --bin deep-canvas-render`, then `deep doctor` again; if the render still fails, attach `deep debug bundle` to a bug report.';
    if (r.answer?.ok !== true || !existsSync(png)) return item('render_failed', 'fail', `the fixture's headless render failed (exit ${r.exit}): ${JSON.stringify(r.answer ?? r.err).slice(0, 400)}`, rebuild);
    const sha = createHash('sha256').update(readFileSync(png)).digest('hex');
    if (sha !== fixture.golden.png_sha256) return item('render_failed', 'fail', `the fixture rendered headless to ${sha}, not its golden ${fixture.golden.png_sha256}`, rebuild);
    return item('healthy', 'ok', `the fixture rendered headless with Vello CPU within its golden (${sha})`, 'Nothing to do.');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function exportItem(target: string, inUse: boolean): Promise<Item> {
  const item = (code: Item['code'], level: Item['level'], evidence: string, fix: string): Item => ({ item: 'canvas.export', agent: AGENT, code, level, evidence, fix });
  const bin = built(target, 'deep-show');
  if (!bin && !inUse) return notCheckedUntilBuilt('canvas.export', 'deep-show');
  if (!bin) return item('binary_missing', 'fail', `no deep-show is built under ${target}, so nothing says which adapter and encoder an export would use`, 'Run `cargo build --locked --bin deep-show`, then `deep doctor` again.');
  const evidence = mkdtempSync(join(tmpdir(), 'deep-doctor-export-'));
  try {
    const r = await answer(bin, ['run'], { evidence, sessions: {}, processes: [], panels: {}, docs: {}, calls: [{ call: 'export_plan' }] });
    const plan = Array.isArray(r.answer?.replies) ? r.answer.replies[0] : undefined;
    if (!isObj(plan) || plan.outcome !== 'planned' || !isObj(plan.encoders)) {
      return item('render_failed', 'fail', `deep-show answered no export plan (exit ${r.exit}): ${JSON.stringify(r.answer ?? r.err).slice(0, 400)}`, 'Run `cargo build --locked --bin deep-show`, then `deep doctor` again.');
    }
    if (!isObj(plan.adapter)) {
      const why = isObj(plan.blocked) && Array.isArray(plan.blocked.issues) && isObj(plan.blocked.issues[0]) ? String(plan.blocked.issues[0].what) : 'no GPU adapter answers';
      return item('gpu_unsupported', 'fail', `an export would be BLOCKED: ${why}`, 'Put the bundled software adapter back beside the canvas core, or run the export on a machine with a GPU, then `deep doctor` again.');
    }
    const waits = (tool: unknown): Obj | undefined => (isObj(tool) && isObj(tool.waits) && isObj(tool.waits.download) ? tool.waits.download : undefined);
    const by = (codec: string): string => {
      const tool = (plan.encoders as Obj)[codec];
      const waiting = waits(tool);
      return isObj(tool) ? `${codec} by ${String(tool.name)}@${String(tool.version)}${tool.hardware === true ? ', in hardware' : ''}${waiting ? `, waiting on its download ${String(waiting.url)}` : ''}` : `${codec} by no encode tool on this machine`;
    };
    const adapter = `${String(plan.adapter.name)}${plan.adapter.software === true ? ', a software adapter beside the core' : ''} through ${String(plan.adapter.backend)}`;
    const evidenceLine = `an export would draw on ${adapter}; ${by('h264')}, ${by('png_seq')}, ${by('aac')}`;
    const download = waits(plan.encoders.h264);
    if (download) return item('binary_missing', 'warn', evidenceLine, `Fetch ${String(download.url)} (${String(download.bytes)} bytes, SHA-256 ${String(download.sha256)}) to ${String(download.to)}, or export as a PNG sequence (\`video.codec: png_seq\`).`);
    return isObj(plan.encoders.h264)
      ? item('healthy', 'ok', evidenceLine, 'Nothing to do.')
      : item('binary_missing', 'warn', evidenceLine, 'Export as a PNG sequence (`video.codec: png_seq`), or run the export on a machine with an H.264 encode tool.');
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

/** Every canvas item, the verdict last. */
export async function canvasItems(env: NodeJS.ProcessEnv, root: string): Promise<Item[]> {
  const target = env.DEEP_DOCTOR_CANVAS_TARGET || join(REPO, 'target');
  const inUse = activePlant() !== 'canvas-missing-never-fails' && (['deep-gpu', 'deep-canvas-render'].some((bin) => built(target, bin)) || (await recordHoldsDocPatched(root)));
  const [gpu, headless, exported] = await Promise.all([gpuItem(target, inUse), headlessItem(target, inUse, env.DEEP_DOCTOR_CANVAS_FAULT), exportItem(target, inUse)]);
  const failed = [gpu, headless].filter((i) => i.level === 'fail');
  const verdict: Item = failed.length
    ? { item: 'canvas.verdict', agent: AGENT, code: 'render_failed', level: 'fail', evidence: `the canvas is unhealthy: ${failed.map((i) => `${i.item} failed`).join(', ')}`, fix: failed[0]!.fix }
    : headless.level === 'ok'
      ? { item: 'canvas.verdict', agent: AGENT, code: 'healthy', level: 'ok', evidence: 'the canvas is healthy: its fixture rendered headless within its golden', fix: 'Nothing to do.' }
      : { item: 'canvas.verdict', agent: AGENT, code: 'not_checked', level: 'skip', evidence: 'unverified: the headless render didn\'t run, so the canvas is never called healthy', fix: headless.code === 'not_checked' && headless.fix.includes('cargo build') ? headless.fix : 'Run `deep doctor` again with the render.' };
  return [gpu, headless, exported, verdict];
}
