import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const folder = resolve(process.argv[2] || join(import.meta.dirname, 'book'));
const dist = join(folder, 'dist');
const out = join(dist, 'web');
const source = readFileSync(join(folder, 'piece.json'));
const document = JSON.parse(source);
const digest = createHash('sha256').update(source).digest('hex');
const core = resolve(import.meta.dirname, '../target/debug/deep-show');
const metadata = join(dist, 'receipt.json');

function verify(receipt) {
  if (receipt.target !== 'web' || !receipt.files.some(f => f.path === 'index.html')) throw Error('Missing web page.');
  for (const f of receipt.files) {
    const file = resolve(out, f.path);
    if (!file.startsWith(out + '/') || createHash('sha256').update(readFileSync(file)).digest('hex') !== f.sha256) {
      throw Error('The exported page does not match the receipt.');
    }
  }
}

function orientOutsideText() {
  const items = Object.values(document.items ?? {});
  const changes = [];
  for (const inset of items) {
    if (inset.kind !== 'inset@1' || !inset.params.face?.endsWith('#bottom')) continue;
    const id = inset.params.face.slice(0, -7);
    const board = document.items[id];
    if (board?.kind !== 'slab@1' || board.at?.rot || board.parent !== inset.parent) continue;
    const hinge = document.assemblies?.[board.parent];
    if (hinge?.motion?.kind !== 'turn' || hinge.motion.axis?.join() !== '0,0,1' || Math.abs(hinge.value) !== 180) continue;
    if (items.some(i => i.parent === id || i !== inset && i.params?.face?.startsWith(id + '#'))) continue;
    const print = Object.values(inset.params.content ?? {});
    if (!print.length || !print.every(i => i.kind === 'text@1' && !i.at?.rot)) continue;
    board.at = { ...board.at, rot: [0, 180, 0] };
    changes.push(id);
  }
  return changes;
}

function build() {
  if (existsSync(metadata)) {
    const previous = JSON.parse(readFileSync(metadata));
    if (previous.document !== digest) throw Error('The piece changed. Move the previous dist folder aside before rebuilding.');
    verify(previous.receipt);
    return previous.receipt;
  }
  if (!existsSync(core)) execFileSync('cargo', ['build', '--locked', '--bin', 'deep-show'], { cwd: resolve(import.meta.dirname, '..'), stdio: 'inherit' });
  const oriented = orientOutsideText();
  mkdirSync(dist, { recursive: true });
  const evidence = mkdtempSync(join(tmpdir(), 'deep-render-'));
  const doc = '01JB0687D00000000000000001';
  try {
    const request = {
      evidence,
      sessions: { author: { thread: 'demo', name: 'Author', process: { pid: process.pid, start: 1 } } },
      panels: { main: { rect: [0, 0, ...(document.size ?? [1280, 800])] } },
      docs: { [doc]: { panel: 'main' } },
      calls: [
        { call: 'deep_show', doc, session: 'author', document, include: ['issues'] },
        { call: 'export', doc, out, video: { codec: 'web', quality: 'master' } },
      ],
    };
    const reply = JSON.parse(execFileSync(core, ['run'], { input: JSON.stringify(request) + '\n', maxBuffer: 1 << 27 }));
    const [shown, exported] = reply.replies ?? [];
    if (!reply.ok || shown?.outcome !== 'presented' || shown.issues.some(i => i.severity === 'error')) {
      throw Error(JSON.stringify(shown?.issues ?? reply.code ?? 'Presentation failed'));
    }
    if (exported?.outcome !== 'exported') throw Error(JSON.stringify(exported?.issues ?? 'Web export failed'));
    verify(exported.receipt);
    writeFileSync(metadata, JSON.stringify({ document: digest, oriented, receipt: exported.receipt }, null, 2) + '\n');
    return exported.receipt;
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

const receipt = build();
console.log(document.title ?? 'Gallery example', receipt.files.length, 'verified files in', out);
