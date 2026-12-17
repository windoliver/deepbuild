import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { budgetsText } from '../scripts/budget-tasks.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const TASK = 'headless-export-1080p30';
const TARGET = 'export_1080p30_seconds';
const SEC = 705_600_000;
const RATE = 48_000;
const SECONDS = 12;
const FRAMES = 360;
const DOC = '01JB0230B00000000000000001';
const HELD = { cpus: 4, memory: '8g', bytes: 7 * 2 ** 30 };

function tone(evidence) {
  const n = SECONDS * RATE;
  const b = Buffer.alloc(44 + n * 8);
  b.write('RIFF', 0, 'ascii'); b.writeUInt32LE(36 + n * 8, 4); b.write('WAVEfmt ', 8, 'ascii'); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(3, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 8, 28); b.writeUInt16LE(8, 32);
  b.writeUInt16LE(32, 34); b.write('data', 36, 'ascii'); b.writeUInt32LE(n * 8, 40);
  for (let i = 0; i < n; i++) for (const c of [0, 1]) b.writeFloatLE(0.2 * Math.sin((2 * Math.PI * (440 + 220 * c) * i) / RATE), 44 + 8 * i + 4 * c);
  const sha = createHash('sha256').update(b).digest('hex');
  mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), b);
  return sha;
}

function scenario(sha) {
  const span = SECONDS * SEC;
  const rect = (id, box, role, order) => ({ id, kind: 'rect@1', name: id, order, params: { box, paint: { fill: { role } } } });
  const document = {
    format: 1, id: 'bench-230', profile: 'film', title: 'Headless export bench', description: 'A bar crossing a 1080p30 frame.', size: [1920, 1080], camera: 'cam',
    transport: { span, frame_rate: [30, 1], sample_rate: RATE },
    items: {
      cam: { id: 'cam', kind: 'camera@1', name: 'cam', order: 'a0', params: { projection: 'orthographic', target: [960, 540, 0], view_width: 1920 } },
      back: rect('back', [0, 0, 1920, 1080], 'muted', 'a1'), bar: rect('bar', [100, 0, 48, 1080], 'accent', 'a2'),
    },
    channels: { bar: { target: 'items/bar/params/box/0', type: 'f32', keys: { k0: { t: 0, value: 100, interp: 'linear' }, k1: { t: span, value: 100 + 4 * FRAMES, interp: 'linear' } } } },
    assets: { sound: { sha256: sha, license: { id: 'CC0-1.0', shareable: true, credit: 'Bench tone.' } } },
    strips: { sound: { track: 1, src: sha, start: 0, in: 0, out: span, rate: 1 } },
  };
  const peer = { pid: 3002, start: 3_000 };
  const processes = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }];
  const calls = [
    { call: 'deep show', peer, doc: DOC, document },
    { call: 'export', doc: DOC, out: '/work/out/film.mp4', size: [1920, 1080], frame_rate: [30, 1], video: { codec: 'h264' }, audio: { codec: 'aac' } },
  ];
  return { evidence: '/work/evidence', sessions: {}, processes, panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [DOC]: { panel: 'main' } }, calls };
}

function measure() {
  const report = (fields) => console.log(JSON.stringify({ task: TASK, ...fields }));
  const info = spawnSync('docker', ['info', '--format', '{{.Architecture}} {{.NCPU}} {{.MemTotal}}'], { encoding: 'utf8', timeout: 30_000 });
  const [arch, cpus, memory] = info.stdout.trim().split(/\s+/);
  if (info.status !== 0) return report({ blocked: `docker is unreachable: ${info.stderr.trim().split('\n').at(-1)}` });
  const runtime = { arch, cpus: Number(cpus), memory_bytes: Number(memory) };
  const platform = arch === 'x86_64' ? 'linux/amd64' : 'linux/arm64';
  const built = spawnSync(process.execPath, ['scripts/headless-image.mjs', '--platform', platform], { cwd: root, encoding: 'utf8', timeout: 5 * 3_600_000 });
  const image = JSON.parse(built.stdout.trim().split('\n').at(-1) || '{}');
  if (image.state !== 'PASS') return report({ blocked: `the headless image isn't built: ${JSON.stringify(image)}`, runtime });
  const fetched = join(homedir(), '.deepbuild', 'openh264');
  mkdirSync(join(root, 'target'), { recursive: true });
  const work = mkdtempSync(join(root, 'target', 'headless-export-'));
  try {
    for (const d of ['evidence', 'out', 'home']) mkdirSync(join(work, d));
    const input = `${JSON.stringify(scenario(tone(join(work, 'evidence'))))}\n`;
    const argv = [
      'run', '--rm', '-i', '--pull', 'never', '--platform', platform, '--network', 'none', '--cpus', String(HELD.cpus), '--memory', HELD.memory,
      '-v', `${work}:/work`, '-w', '/work', '-e', 'HOME=/work/home',
      ...(existsSync(fetched) ? ['-v', `${fetched}:/work/home/.deepbuild/openh264:ro`] : []), image.image, 'deep-show', 'run',
    ];
    const started = Date.now();
    const ran = spawnSync('docker', argv, { input, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 3_600_000 });
    const outside = (Date.now() - started) / 1000;
    const reply = ran.status === 0 ? JSON.parse(ran.stdout.trim().split('\n').at(-1)).replies?.[1] : null;
    if (reply?.outcome !== 'exported') return report({ blocked: `the export wasn't delivered: ${JSON.stringify(reply ?? ran.stderr.slice(-1500)).slice(0, 2000)}`, runtime });
    report({ platform, emulated: image.emulated, runtime, wall_s: reply.receipt.timing?.wall, outside_s: outside, frames: reply.receipt.frames, encoder: reply.receipt.encoder, adapter: reply.receipt.adapter });
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

function judge(current) {
  const { targets } = JSON.parse(budgetsText(join(root, 'benchmarks', 'budgets.json'))).tasks.find((t) => t.id === TASK);
  const limit = targets[TARGET];
  const verdict = (status, reason) => ({ task: TASK, status, targets: { [TARGET]: { status, limit, value: current?.wall_s ?? null, ...(reason ? { reason } : {}) } }, ...(reason ? { reason } : {}) });
  if (!current || current.blocked) return verdict('BLOCKED', current?.blocked ?? 'no reading');
  if (current.frames !== FRAMES || !Number.isFinite(current.wall_s)) return verdict('INVALID', `the reading holds ${current.frames} frames in ${current.wall_s} s, not ${FRAMES} frames timed`);
  const off = [
    current.runtime.arch === 'x86_64' ? null : `the container runtime is ${current.runtime.arch}, not x86_64`,
    current.emulated ? 'the image runs under emulation' : null,
    current.runtime.cpus >= HELD.cpus ? null : `the runtime has ${current.runtime.cpus} CPUs, fewer than ${HELD.cpus}`,
    current.runtime.memory_bytes >= HELD.bytes ? null : 'the runtime has less than 8 GB',
  ].filter(Boolean);
  if (off.length) return verdict('INCONCLUSIVE', `${current.wall_s} s against ${limit} s is a reading, not a result: ${off.join('; ')}`);
  return current.wall_s < limit ? verdict('PASS') : verdict('FAIL', `${current.wall_s} s, not under ${limit} s`);
}

if (process.argv[2] === 'judge') {
  try { console.log(JSON.stringify(judge(JSON.parse(readFileSync(0, 'utf8'))?.current))); }
  catch (error) { console.log(JSON.stringify({ task: TASK, status: 'BLOCKED', targets: {}, reason: `invalid judge input: ${error.message}` })); }
} else {
  measure();
}
