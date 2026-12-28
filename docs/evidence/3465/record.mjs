import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, loadavg, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = process.cwd();
const [binDir, label, outFile] = [resolve(process.argv[2]), process.argv[3], resolve(process.argv[4])];
const H = await import(join(root, 'tests/acceptance/3465/helpers.ts'));
const { board, sessionLine } = await import(join(root, 'tests/acceptance/3467/helpers.ts'));
const { shownOf } = await import(join(root, 'tests/acceptance/3467/judges.ts'));

const dir = mkdtempSync(join(tmpdir(), 'deep-3465-record-'));
const tilde = (text) => text.split(homedir()).join('~').split(dir).join('<tmp>');
const fx = H.fixtures(dir);

function show(calls) {
  const evidence = join(dir, `evidence-${Math.random().toString(36).slice(2)}`);
  mkdirSync(evidence, { recursive: true });
  const run = spawnSync(join(binDir, 'deep-show'), ['run'], { cwd: root, input: `${JSON.stringify({ evidence, calls })}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
  const line = (run.stdout ?? '').split('\n').find((l) => l !== '');
  return line ? JSON.parse(line).replies : [{ exit: run.status, stderr: (run.stderr ?? '').slice(-600) }];
}

function worker(path, want) {
  const out = join(dir, `frames-${Math.random().toString(36).slice(2)}`);
  const [probe, decode] = show([{ call: 'media_import', path }, H.decodeFrames(path, out, [0])]);
  const stream = H.videoStreamOf(probe);
  const frames = H.workerFrames(decode, out);
  const frame0 = typeof frames === 'string'
    ? { refused_or_error: frames }
    : { planes: frames[0].planes, bytes: frames[0].bytes.length, file_sha256: H.sha256(frames[0].bytes), ...(want && { off_ffmpeg_8bit_by_more_than_1: H.planesOffByMoreThanOne(frames[0].bytes, want, 'frame 0') }) };
  return { probe_video_stream: stream, frame0 };
}

function live(path) {
  const store = join(dir, `store-${Math.random().toString(36).slice(2)}`);
  const sha = H.putStore(store, readFileSync(path));
  const doc = board(`3465-record-${sha.slice(0, 8)}`, sha, [H.W, H.H], 1);
  const run = spawnSync(join(binDir, 'deep-canvas-render'), ['session'], { cwd: root, input: `${JSON.stringify(sessionLine(doc, store, [H.frameMiddle(0)]))}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
  const line = (run.stdout ?? '').split('\n').find((l) => l !== '');
  const answer = line ? JSON.parse(line) : { exit: run.status, stderr: (run.stderr ?? '').slice(-600) };
  const shown = shownOf(answer, 'rec', 'session');
  return typeof shown === 'string' ? { not_shown: shown, answer: H.brief(answer, 1500) } : { planes: shown[0]?.planes ?? null };
}

const record = { side: label, at: new Date().toISOString(), load: loadavg(), binaries: { 'deep-show': H.sha256(readFileSync(join(binDir, 'deep-show'))), 'deep-canvas-render': H.sha256(readFileSync(join(binDir, 'deep-canvas-render'))) }, fixtures: {} };
for (const [name, path] of Object.entries(fx)) {
  const tenBit = name !== 'bt709_8';
  const want = tenBit ? H.ffmpegFrame0As8Bit(path) : null;
  record.fixtures[name] = {
    asset: H.sha256(readFileSync(path)),
    ffmpeg_frame0_8bit_planes: want && H.sha256(want),
    worker: worker(path, want),
    live: live(path),
  };
}
writeFileSync(outFile, `${tilde(JSON.stringify(record, null, 2))}\n`);
console.log(tilde(outFile));
