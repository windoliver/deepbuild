#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const FLICKS = 705_600_000;
const DOC = '01JB077E000000000000000001';
const PROBE_RATE = [5, 1];

function args() {
  const a = process.argv.slice(2);
  const get = (k) => {
    const i = a.indexOf(k);
    if (i < 0 || !a[i + 1]) throw Error(`usage: node scripts/checkpoint-77-films.mjs --films <dir> --out <dir> (missing ${k})`);
    return resolve(a[i + 1]);
  };
  return { films: get('--films'), out: get('--out') };
}

const sha = (b) => createHash('sha256').update(b).digest('hex');
const run = (cmd, argv, opts = {}) => {
  const r = spawnSync(cmd, argv, { encoding: 'utf8', maxBuffer: 1 << 30, ...opts });
  if (r.status !== 0) throw Error(`${cmd} ${argv.join(' ')} failed: ${(r.stderr ?? '').slice(-2000)}`);
  return r.stdout;
};
const filesIn = (dir) => (existsSync(dir) ? readdirSync(dir).sort().flatMap((e) => (statSync(join(dir, e)).isDirectory() ? filesIn(join(dir, e)) : [join(dir, e)])) : []);

function flicks(v) {
  if (typeof v === 'number') return v;
  const m = /^(\d+(?:\.\d+)?)s$/.exec(String(v));
  if (!m) throw Error(`not a time: ${JSON.stringify(v)}`);
  return Math.round(Number(m[1]) * FLICKS);
}

const scenario = (evidence, calls) => ({
  evidence, sessions: {}, calls,
  processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }],
  panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [DOC]: { panel: 'main' } },
});
const present = (document) => ({ call: 'deep show', peer: { pid: 3002, start: 3_000 }, doc: DOC, document, include: ['issues'] });

function play(show, evidence, calls) {
  const out = JSON.parse(run(show, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario(evidence, calls))}\n` }).trim().split('\n').pop());
  return out.replies ?? [out];
}

function stocked(dir, work, name) {
  const evidence = join(work, `${name}-evidence`);
  for (const file of filesIn(join(dir, 'assets'))) {
    const bytes = readFileSync(file);
    const h = sha(bytes);
    mkdirSync(join(evidence, h.slice(0, 2)), { recursive: true });
    writeFileSync(join(evidence, h.slice(0, 2), h.slice(2)), bytes);
  }
  return evidence;
}

function signature(show, evidence, document, span, seqDir) {
  rmSync(seqDir, { recursive: true, force: true });
  const [shown, exported, mixed] = play(show, evidence, [
    present(document),
    { call: 'export', doc: DOC, out: seqDir, video: { codec: 'png_seq' }, frame_rate: PROBE_RATE },
    { call: 'media_mix', doc: document, segments: [{ from: 0, to: span }] },
  ]);
  const issues = (shown?.issues ?? []).map((i) => `${i.code}@${i.path ?? ''}`).sort();
  return JSON.stringify({
    shown: shown?.outcome, issues,
    frames: exported?.receipt?.frame_hashes ?? exported?.code ?? exported?.outcome ?? null,
    mix: mixed?.mix?.segments?.[0]?.sha256 ?? mixed?.code ?? mixed?.outcome ?? null,
  });
}

function removeAt(v, parts) {
  if (v === null || typeof v !== 'object') return 0;
  const [head, ...rest] = parts;
  const keys = head === '*' ? Object.keys(v) : Object.prototype.hasOwnProperty.call(v, head) ? [head] : [];
  let n = 0;
  for (const k of keys) {
    if (rest.length === 0) {
      if (Array.isArray(v)) v[Number(k)] = null; else delete v[k];
      n++;
    } else n += removeAt(v[k], rest);
  }
  if (Array.isArray(v) && rest.length === 0) for (let i = v.length - 1; i >= 0; i--) if (v[i] === null) v.splice(i, 1);
  return n;
}

function shifted(v) {
  if (typeof v === 'number') return v * 1.25 + 7;
  if (typeof v === 'string') return /^\d+(\.\d+)?s$/.test(v) ? `${Number(v.slice(0, -1)) * 0.5}s` : `${v}-shifted`;
  if (Array.isArray(v)) return v.map(shifted);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'kind' || k === 'id' ? x : shifted(x)]));
  return v;
}

function shiftAt(v, parts) {
  if (v === null || typeof v !== 'object') return 0;
  const [head, ...rest] = parts;
  const keys = head === '*' ? Object.keys(v) : Object.prototype.hasOwnProperty.call(v, head) ? [head] : [];
  let n = 0;
  for (const k of keys) {
    if (rest.length === 0) { v[k] = shifted(v[k]); n++; } else n += shiftAt(v[k], rest);
  }
  return n;
}

function shiftKind(v, kind) {
  if (Array.isArray(v)) return v.reduce((s, x) => s + shiftKind(x, kind), 0);
  if (v === null || typeof v !== 'object') return 0;
  let n = 0;
  for (const x of Object.values(v)) {
    if (x && typeof x === 'object' && !Array.isArray(x) && x.kind === kind && x.params) { x.params = shifted(x.params); n++; } else n += shiftKind(x, kind);
  }
  return n;
}

function removeKind(v, kind) {
  let n = 0;
  if (Array.isArray(v)) return v.reduce((s, x) => s + removeKind(x, kind), 0);
  if (v === null || typeof v !== 'object') return 0;
  for (const [k, x] of Object.entries(v)) {
    if (x && typeof x === 'object' && !Array.isArray(x) && x.kind === kind) { delete v[k]; n++; } else n += removeKind(x, kind);
  }
  return n;
}

function exportWhole(show, evidence, document, mp4) {
  const [shown, exported] = play(show, evidence, [present(document), { call: 'export', doc: DOC, out: mp4, video: { codec: 'h264' }, audio: { codec: 'aac' } }]);
  if (shown?.outcome !== 'presented' || exported?.outcome !== 'exported') throw Error(`the export failed: ${JSON.stringify([shown, exported]).slice(0, 2000)}`);
  return exported.receipt;
}

function main() {
  const { films, out } = args();
  run('cargo', ['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full'], {
    cwd: REPO, stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' },
  });
  const work = mkdtempSync(join(tmpdir(), 'deep-77-check-'));
  const show = join(work, 'deep-show');
  copyFileSync(join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'debug', 'deep-show'), show);
  mkdirSync(out, { recursive: true });
  const rows = [];
  try {
    for (const name of readdirSync(films).sort()) {
      const dir = join(films, name);
      if (!existsSync(join(dir, 'film.json')) || !existsSync(join(dir, 'manifest.json'))) continue;
      const document = JSON.parse(readFileSync(join(dir, 'film.json'), 'utf8'));
      const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
      const span = flicks(document.transport.span);
      const [num, den] = document.transport.frame_rate;
      const evidence = stocked(dir, work, name);
      const seqDir = join(work, `${name}-seq`);
      const base = signature(show, evidence, document, span, seqDir);
      const unreached = [];
      const probe = (entry, cuts) => {
        const reached = cuts.some((cut) => {
          const changed = structuredClone(document);
          return cut(changed) > 0 && signature(show, evidence, changed, span, seqDir) !== base;
        });
        if (!reached) unreached.push(entry);
      };
      for (const kind of manifest.kinds) probe(kind, [(d) => removeKind(d, kind), (d) => shiftKind(d, kind)]);
      for (const field of manifest.fields) probe(field, [(d) => removeAt(d, field.split('/')), (d) => shiftAt(d, field.split('/'))]);
      const mp4 = join(work, `${name}.mp4`);
      exportWhole(show, evidence, document, mp4);
      const frame = Math.floor((flicks(manifest.shot) * num) / (FLICKS * den));
      run('ffmpeg', ['-v', 'error', '-y', '-i', mp4, '-vf', `select=eq(n\\,${frame})`, '-frames:v', '1', '-pix_fmt', 'rgb24', join(out, `${name}.png`)]);
      copyFileSync(mp4, join(out, `${name}.mp4`));
      rows.push({ film: name, result: unreached.length ? 'INVALID' : 'PASS', unreached });
      console.log(`${name}: ${unreached.length ? `INVALID, unreached ${unreached.join(', ')}` : 'PASS'}`);
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  console.log(JSON.stringify({ films: rows }));
}

main();
