import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { idleMark, idleSince, judgeMachine } from '../scripts/benchmark.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const SEC = 705_600_000;
const RATE = 48_000;
const SECONDS = 4;
const METRES_A_SECOND = 10;
const BLOCK = 128;
const [planted] = process.argv.slice(2);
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

const dir = mkdtempSync(join(tmpdir(), 'deep-spatial-bench-'));
try {
  const evidence = join(dir, 'evidence');
  const kept = (bytes) => {
    const sha = createHash('sha256').update(bytes).digest('hex');
    mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
    writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), bytes);
    return sha;
  };
  const sha = kept(toneWav(440));
  const centres = [[-30, 0, -50], [-10, 0, -50], [10, 0, -50], [30, 0, -50]];
  const doppler = { c: 343, scale: 1 };
  const docOf = (spatial) => ({
    transport: { sample_rate: RATE, span: SECONDS * SEC },
    strips: {},
    buses: Object.fromEntries(centres.map((_, k) => [`zone${k + 1}`, {}])),
    occurrences: { crowd: Array.from({ length: 32 }, (_, i) => ({ t: 0, kind: 'voice', a: i + 1, b: 0, point: [centres[i % 4][0] + ((i >> 2) - 3.5), 0, -50] })) },
    spawns: { crowd: { on: { list: 'crowd' }, play: { src: { asset: sha }, in: 0, out: SECONDS * SEC }, at: 'point', max_voices: 32, ...(spatial ? { doppler } : {}) } },
    scene: {
      camera: { position: [0, 0, 0], forward: [0, 0, -1] },
      listener: { item: 'walker' },
      items: { walker: { position: { keys: [{ t: 0, value: [0, 0, 0], interp: 'linear' }, { t: SECONDS * SEC, value: [0, 0, -METRES_A_SECOND * SECONDS] }] } } },
      ...(spatial ? { zones: centres.map((c, k) => ({ box: { min: [c[0] - 10, -10, c[2] - 10], max: [c[0] + 10, 10, c[2] + 10] }, send: { bus: `zone${k + 1}`, dB: -6 }, fade: 1 })) } : {}),
    },
  });
  const started = (scenario) => spawnSync(join(target, 'release', 'deep-show'), ['run'], { input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const mixed = (spatial) => {
    const scenario = { evidence, ...(planted ? { planted } : {}), calls: [{ call: 'media_mix', doc: docOf(spatial), segments: [{ from: 0, to: SECONDS * SEC }] }] };
    const from = performance.now();
    const run = started(scenario);
    const ms = performance.now() - from;
    const mix = JSON.parse(run.stdout.trim().split('\n').pop() || '{}').replies?.[0]?.mix;
    const sha256 = mix?.segments?.[0]?.sha256;
    if (!sha256 || mix.voices?.length !== 32) throw Error(`the mix didn't play its 32 voices: ${run.stdout.slice(0, 2000)}${run.stderr.slice(0, 2000)}`);
    return { ms, sha256, voices: mix.voices.map((voice) => voice.blocks ?? []) };
  };
  const untimed = started({ evidence, calls: [] });
  if (untimed.status !== 0) throw Error(`the untimed start exited ${untimed.status}: ${untimed.stderr.slice(0, 2000)}`);
  const mark = idleMark();
  const [on, off] = [mixed(true), mixed(false)];
  const idle = idleSince(mark);
  if (!on.voices.every((blocks) => blocks.some(({ pitch }) => pitch !== 1))) throw Error('a voice mixed with doppler never changed its pitch');
  if (!on.voices.every((blocks) => blocks.some(({ sends }) => Object.keys(sends ?? {}).length > 0))) throw Error('a voice mixed with zones sent to none of them');
  if (on.sha256 === off.sha256) throw Error('doppler and zones changed no sample, so the timed mix did none of their work');
  const machine = judgeMachine();
  const unjudged = machine.status !== 'PASS' ? machine.reason : idle === null ? "the idle cores weren't read" : idle < 1000 ? `${idle} thousandths of a core idle, under one core` : null;
  const reading = (on.ms - off.ms) / ((SECONDS * RATE) / BLOCK);
  console.log(JSON.stringify({ addedMsPerBlock: unjudged ? null : reading, reading, ...(unjudged ? { unjudged } : {}), onMs: Math.round(on.ms), offMs: Math.round(off.ms), work: { mixes: 2, voices: 32, blocks: on.voices.flat().length } }));
} finally {
  rmSync(dir, { recursive: true, force: true });
}
