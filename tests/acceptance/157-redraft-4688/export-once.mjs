import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SEC = 705_600_000;
const DOC = '01JB96D0000000000000000157';
const RATE = 48_000;
const SECONDS = 10;
const FPS = 60;
const FRAMES = SECONDS * FPS;
const [WIDTH, HEIGHT] = [1920, 1080];

function tone(evidence) {
  const bytes = SECONDS * RATE * 8;
  const b = Buffer.alloc(44 + bytes);
  b.write('RIFF', 0, 'ascii'); b.writeUInt32LE(36 + bytes, 4); b.write('WAVEfmt ', 8, 'ascii'); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(3, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 8, 28); b.writeUInt16LE(8, 32);
  b.writeUInt16LE(32, 34); b.write('data', 36, 'ascii'); b.writeUInt32LE(bytes, 40);
  for (let i = 0; i < SECONDS * RATE; i++) for (const c of [0, 1]) b.writeFloatLE(0.2 * Math.sin((2 * Math.PI * (440 + 220 * c) * i) / RATE), 44 + 8 * i + 4 * c);
  const sha = createHash('sha256').update(b).digest('hex');
  mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), b);
  return sha;
}

function scenario(evidence, out) {
  const sha = tone(evidence);
  const frame = SEC / FPS;
  const rect = (id, box, role, order) => ({ id, kind: 'rect@1', name: id, order, params: { box, paint: { fill: { role } } } });
  const document = {
    format: 1, id: 'redraft-157-budgets', profile: 'film', title: 'Fidelity decode budget', description: 'A bar crossing a 1080p60 frame, one pixel a frame.', size: [WIDTH, HEIGHT], camera: 'cam',
    transport: { span: FRAMES * frame, frame_rate: [FPS, 1], sample_rate: RATE },
    items: {
      cam: { id: 'cam', kind: 'camera@1', name: 'cam', order: 'a0', params: { projection: 'orthographic', target: [WIDTH / 2, HEIGHT / 2, 0], view_width: WIDTH } },
      back: rect('back', [0, 0, WIDTH, HEIGHT], 'muted', 'a1'),
      bar: rect('bar', [100, 0, 48, HEIGHT], 'accent', 'a2'),
    },
    channels: { bar: { target: 'items/bar/params/box/0', type: 'f32', keys: { k0: { t: 0, value: 100, interp: 'linear' }, k1: { t: FRAMES * frame, value: 100 + FRAMES, interp: 'linear' } } } },
    assets: { sound: { sha256: sha, license: { id: 'CC0-1.0', shareable: true, credit: 'Budget tone.' } } },
    strips: { sound: { track: 1, src: sha, start: 0, in: 0, out: SECONDS * SEC, rate: 1 } },
  };
  const peer = { pid: 3002, start: 3_000 };
  const processes = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }];
  const calls = [{ call: 'deep show', peer, doc: DOC, document }, { call: 'export', doc: DOC, out, video: { codec: 'h264' }, audio: { codec: 'aac' } }];
  return { evidence, sessions: {}, processes, panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [DOC]: { panel: 'main' } }, calls };
}

const bin = process.argv[2];
const evidence = mkdtempSync(join(tmpdir(), 'deep-157-redraft-budget-'));
let code = 0;
try {
  const input = `${JSON.stringify(scenario(evidence, join(evidence, 'film.mp4')))}\n`;
  // deadline: one release export of 600 frames at 1080p60 with its read-back takes well under a minute; 540 s ends it before measureOnce's 600 s bound
  const ran = spawnSync(bin, ['run'], { input, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 540_000 });
  const answer = (() => { try { return JSON.parse(ran.stdout.trim().split('\n').at(-1) ?? ''); } catch { return null; } })();
  const reply = answer?.replies?.[1];
  const receipt = reply?.receipt;
  const summary = {
    outcome: reply?.outcome ?? null,
    status: ran.status,
    frames: receipt?.fidelity?.frames ?? null,
    decode_seconds: receipt?.fidelity?.decode_seconds ?? null,
    probe_seconds: receipt?.color_probe?.seconds ?? null,
  };
  if (summary.outcome !== 'exported') {
    code = 2;
    summary.why = `${ran.error?.message ?? ''} ${JSON.stringify(reply ?? answer ?? ran.stderr).slice(0, 2000)}`.trim();
  }
  process.stdout.write(`${JSON.stringify(summary)}\n`);
} finally {
  rmSync(evidence, { recursive: true, force: true });
}
process.exitCode = code;
