import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { teamRules } from './team-rules.mjs';

const assembler = process.argv[2];
if (!assembler) throw Error('usage: node scripts/team-match.mjs <assembler>');
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const GALLERY = join(REPO, 'crates', 'deep-show', 'gallery'), NAME = 'team_01_match';
const at = (ext) => join(GALLERY, `${NAME}.${ext}`);
const sha256 = (b) => createHash('sha256').update(b).digest('hex');
const channel = /channel\s*=\s*"([^"]+)"/.exec(readFileSync(join(REPO, 'rust-toolchain.toml'), 'utf8'))[1];
const env = { ...process.env, RUSTUP_TOOLCHAIN: channel };
function run(program, args) {
  const r = spawnSync(program, args, { encoding: 'utf8', env });
  if (r.status !== 0) throw Error(`${program} failed: ${r.error ?? r.stderr}`);
  return r.stdout.trim();
}

const PAGES = 256;
const uleb = (n) => { const out = []; do { out.push((n & 127) | (n > 127 ? 128 : 0)); n >>>= 7; } while (n); return Buffer.from(out); };
const text = (s) => Buffer.concat([uleb(s.length), Buffer.from(s)]);
function withLinearMemory(bytes) {
  let offset = 8;
  const read = () => { let n = 0, shift = 0, b; do { b = bytes[offset++]; n |= (b & 127) << shift; shift += 7; } while (b & 128); return n >>> 0; };
  while (offset < bytes.length) {
    const start = offset, id = bytes[offset++], size = read(), body = offset;
    offset += size;
    if (id !== 2) continue;
    const from = Buffer.concat([text('env'), text('memory')]), to = Buffer.concat([text('env'), text('__linear_memory')]);
    const held = bytes.subarray(body, offset), found = held.indexOf(from);
    if (found < 0 || held.indexOf(from, found + 1) >= 0) throw Error('the linked program imports its memory once, as env.memory');
    const named = Buffer.concat([held.subarray(0, found), to, held.subarray(found + from.length)]);
    return Buffer.concat([bytes.subarray(0, start), Buffer.from([id]), uleb(named.length), named, bytes.subarray(offset)]);
  }
  throw Error('the linked program has no import section');
}

const dir = mkdtempSync(join(tmpdir(), 'team-match-'));
try {
  const [shim, body, linked] = [`${NAME}.wasm`, 'match.o', 'linked.wasm'].map((f) => join(dir, f));
  run(assembler, [dir, '--program', at('wat')]);
  run('rustc', [
    '--target', 'wasm32-unknown-unknown', '--crate-type=lib', '--crate-name', 'team_match', '--edition', '2021', '--emit=obj',
    '-C', 'opt-level=3', '-C', 'panic=abort', '-C', 'target-cpu=mvp', '-C', 'debuginfo=0',
    '-C', 'target-feature=+bulk-memory,+sign-ext,+nontrapping-fptoint', '-o', body, at('rs'),
  ]);
  const sysroot = run('rustc', ['--print', 'sysroot']), host = /host: (.+)/.exec(run('rustc', ['-vV']))[1];
  const memory = PAGES * 65536;
  run(join(sysroot, 'lib', 'rustlib', host, 'bin', 'rust-lld'), [
    '-flavor', 'wasm', '-r', '--import-memory', `--initial-memory=${memory}`, `--max-memory=${memory}`, shim, body, '-o', linked,
  ]);
  writeFileSync(at('wasm'), withLinearMemory(readFileSync(linked)));
} finally { rmSync(dir, { recursive: true, force: true }); }

const slot = (attack, defend, pull, min, max) => ({ attack, defend, pull, min, max });
writeFileSync(at('tmr'), teamRules({
  pitch: [105, 68], goal: { width: 7.32, height: 2.44 }, radius: 0.11,
  speeds: { top: 7.5, turn: 360, pass: 14, reaction: 0.25, control: { radius: 1, speed: 14 } },
  periods: [90, 90],
  slots: [
    slot([-46, 0], [-50, 0], [0.08, 0.06], [-51.5, -6], [-36, 6]),
    slot([-8, 26], [-22, 19], [0.55, 0.3], [-44, 6], [34, 33]),
    slot([-20, 9], [-26, 7], [0.5, 0.25], [-46, -6], [14, 24]),
    slot([-20, -9], [-26, -7], [0.5, 0.25], [-46, -24], [14, 6]),
    slot([-8, -26], [-22, -19], [0.55, 0.3], [-44, -33], [34, -6]),
    slot([4, 0], [-13, 0], [0.55, 0.4], [-38, -20], [36, 20]),
    slot([12, 15], [-10, 13], [0.55, 0.35], [-36, -4], [42, 32]),
    slot([12, -15], [-10, -13], [0.55, 0.35], [-36, -32], [42, 4]),
    slot([26, 24], [4, 20], [0.5, 0.3], [-26, 4], [48, 33]),
    slot([28, 0], [9, 0], [0.5, 0.35], [-20, -18], [48, 18]),
    slot([26, -24], [4, -20], [0.5, 0.3], [-26, -33], [48, -4]),
  ],
}));
writeFileSync(at('bin'), Buffer.alloc(8));

const pack = JSON.parse(readFileSync(join(REPO, 'packs', 'team-1.0.0', 'pack.json'), 'utf8'));
const library = pack.assets.find((a) => a.path === 'objects/team_ref.wasm').sha256;
let document = readFileSync(at('json'), 'utf8');
const { params } = JSON.parse(document).items.match;
const now = [[params.program, 'wasm'], [params.assets[0], 'tmr'], [params.assets[1], 'bin']].map(([old, ext]) => [old, sha256(readFileSync(at(ext)))]);
for (const [old, sha] of [...now, [params.links[0].asset, library]]) document = document.replaceAll(old, sha);
writeFileSync(at('json'), document);
const LIST = join(GALLERY, 'gallery.json'), list = readFileSync(LIST, 'utf8');
const listed = JSON.parse(list).examples.find((e) => e.file === `${NAME}.json`).hash;
writeFileSync(LIST, list.replaceAll(listed, sha256(document)));
