import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const SEC = 705_600_000;
const RATE = 48_000;
const SECONDS = 10;
const built = spawnSync('cargo', ['build', '--locked', '--release', '-p', 'deep-show', '--bin', 'deep-show'], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
if (built.status !== 0) throw Error(`cargo build --release -p deep-show exited ${built.status}`);
const target = process.env.CARGO_TARGET_DIR ?? join(root, 'target');

function toneWav(hertz) {
  const frames = SECONDS * RATE;
  const wav = Buffer.alloc(44 + 2 * frames);
  wav.write('RIFF', 0, 'ascii');
  wav.writeUInt32LE(36 + 2 * frames, 4);
  wav.write('WAVEfmt ', 8, 'ascii');
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(RATE, 24);
  wav.writeUInt32LE(2 * RATE, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36, 'ascii');
  wav.writeUInt32LE(2 * frames, 40);
  for (let i = 0; i < frames; i++) wav.writeInt16LE(Math.round(8192 * Math.sin((2 * Math.PI * hertz * i) / RATE)), 44 + 2 * i);
  return wav;
}

const dir = mkdtempSync(join(tmpdir(), 'deep-spawn-bench-'));
try {
  const evidence = join(dir, 'evidence');
  const kept = (bytes) => {
    const sha = createHash('sha256').update(bytes).digest('hex');
    mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
    writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), bytes);
    return sha;
  };
  const track = (hertz) => ({ src: { asset: kept(toneWav(hertz)) }, in: 0, out: SECONDS * SEC });
  const quantize = { tempo: 120, grid: 'bar' };
  const changes = Array.from({ length: 8 }, (_, n) => ({ t: Math.round((n + 0.6) * SEC), kind: n % 2 ? 'a' : 'b', a: n + 1, b: 0 }));
  const doc = {
    transport: { sample_rate: RATE, span: SECONDS * SEC },
    strips: {},
    buses: { master: { gain: -12 } },
    occurrences: { music: [{ t: 0, kind: 'a', a: 0, b: 0 }, ...changes] },
    spawns: {
      a: { on: { list: 'music', kinds: ['a'] }, play: track(220), quantize, ends: { spawns: ['b'] }, enter: 'same_position' },
      b: { on: { list: 'music', kinds: ['b'] }, play: track(330), quantize, ends: { spawns: ['a'] }, enter: 'same_position' },
    },
  };
  const scenario = { evidence, calls: [{ call: 'media_mix', doc, segments: [{ from: 0, to: SECONDS * SEC }] }] };
  const t0 = performance.now();
  const run = spawnSync(join(target, 'release', 'deep-show'), ['run'], { input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const ms = Math.round(performance.now() - t0);
  const mixed = JSON.parse(run.stdout.trim().split('\n').pop() ?? '{}').replies?.[0]?.mix;
  const gridLines = Object.values(mixed?.spawns ?? {}).reduce((sum, spawn) => sum + spawn.grid_lines, 0);
  if (!mixed?.segments?.[0]?.sha256 || mixed.voices?.length !== 9 || gridLines !== 9) throw Error(`the mix didn't play its 9 voices on 9 grid lines: ${run.stdout.slice(0, 2000)}${run.stderr.slice(0, 2000)}`);
  console.log(JSON.stringify({ ms, work: { grid_lines: gridLines } }));
} finally {
  rmSync(dir, { recursive: true, force: true });
}
