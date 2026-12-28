import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha256Hex } from './png.mjs';

export const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const deepShow = join(repoRoot, 'target', 'debug', 'deep-show');

export function buildDeepShow() {
  const built = spawnSync(join(repoRoot, 'scripts', 'lease'), ['cargo', 'build', '-p', 'deep-show', '--bin', 'deep-show'], {
    cwd: repoRoot,
    encoding: 'utf8',
    env: { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' },
    maxBuffer: 1 << 26,
  });
  if (built.status !== 0) throw Error(`deep-show did not build:\n${built.stderr}`);
}

const storePath = (store, sha) => join(store, sha.slice(0, 2), sha.slice(2));

function keepInStore(store, bytes) {
  const sha = sha256Hex(bytes);
  mkdirSync(dirname(storePath(store, sha)), { recursive: true });
  writeFileSync(storePath(store, sha), bytes);
  return sha;
}

export function snapshotThroughRenderBack(document, size, assets) {
  const scratch = mkdtempSync(join(tmpdir(), 'render-back-674-'));
  try {
    const store = join(scratch, 'evidence');
    mkdirSync(join(scratch, 'home'), { recursive: true });
    for (const bytes of assets) keepInStore(store, bytes);
    const doc = '01JF0000000000000000000674';
    const line = JSON.stringify({
      evidence: store,
      sessions: { agent: { thread: 'thread-674', name: 'Agent', process: { pid: 674, start: 0 } } },
      panels: { board: { rect: [0, 0, ...document.size] } },
      docs: { [doc]: { panel: 'board' } },
      calls: [{ call: 'deep_show', session: 'agent', doc, document, include: ['issues', 'pixels'], size }],
    });
    const run = spawnSync(deepShow, ['run'], {
      input: `${line}\n`,
      encoding: 'utf8',
      env: { ...process.env, HOME: join(scratch, 'home') },
      maxBuffer: 1 << 26,
    });
    if (run.status !== 0) throw Error(`deep-show run exited ${run.status}:\n${run.stdout}\n${run.stderr}`);
    const reply = JSON.parse(run.stdout.trim().split('\n').at(-1)).replies[0];
    const snapshot = reply.snapshots?.[0];
    return { reply, png: snapshot ? readFileSync(storePath(store, snapshot.sha256)) : null };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}
