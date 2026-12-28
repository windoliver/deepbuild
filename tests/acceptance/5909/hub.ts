import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { packageDigest, openExtensionHost, openTrust } from '../../../packages/extension-host/src/index.ts';
import { openAsks } from '../../../packages/asks/src/index.ts';
import { openEvidenceStore } from '../../../packages/evidence/src/index.ts';
import { openRecord } from '../../../packages/record/src/index.ts';
import { openSupervisor } from '../../../packages/supervisor/src/index.ts';
import { ulid } from '../26/helpers.ts';
import { CLI, Log, PROMPT, REPO, claim, cut, draft, git, makeWorld, open, runsOf, sha256, startHub, type Claim, type Ev, type Line, type Worker, type World } from '../3229/helpers.ts';
import { runSeed, type HeldOut } from './helpers.ts';

export { FIXED, cleanup, filesHolding } from '../3229/helpers.ts';

const PLAYTEST_DIR = join(REPO, 'packages', 'checks', 'playtest');
const MAZE_WASM = join(PLAYTEST_DIR, 'fixtures', 'maze.wasm');
const MAZE = '01JB5909P00000000000000001';
export const CHECK = 'maze-playtest';
export const LOCKED_SEED = 184;
export const LOCKED_RUNS = 2;
export const HELD_OUT_RUNS = 3;
const PLAY = {
  piece: `${MAZE}@1`, play: { values: { presses: 'maze.presses' } }, bots: [{ policy: { pick: { arrow: { from: [0, 1, 2, 3], every: 0.25 } } } }],
  runs: LOCKED_RUNS, held_out: HELD_OUT_RUNS, seed: LOCKED_SEED, span: { steps: 60 }, goals: [{ name: 'pressed', when: 'presses >= 1' }], piece_seed: 'run', frames: { every: 0 },
};

function mazeDocument(program: string): Line {
  return {
    seed: 184, controls: { arrow: { kind: 'slider', range: [0, 3], increment: 1, default: 0 } },
    items: { maze: { kind: 'logic@1', params: { program, step_rate: 60, reads: ['arrow'], writes: { pos: { type: 'i32', count: 2 }, won: { type: 'i32' }, presses: { type: 'i32' } } } } },
  };
}

function commitTheSpec(w: World, gateRuns: number): void {
  const repo = join(w.tmp, 'repo');
  const spec = { claims: { done: { checks: [CHECK] } }, checks: { [CHECK]: { kind: 'playtest', play: PLAY, runs: gateRuns } } };
  writeFileSync(join(repo, '.deepbuild', 'done.yaml'), `${JSON.stringify(spec, null, 2)}\n`);
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'the maze playtest in the spec');
  for (const tree of w.trees) git(tree, 'merge', '-q', '--ff-only', 'main');
}

async function keepTheMaze(w: World): Promise<void> {
  const evidence = await openEvidenceStore({ root: join(w.root, 'evidence') });
  const put = async (bytes: Uint8Array, kind: string): Promise<string> => {
    const r = await evidence.connect({ role: 'deepbuild', via: 'render' }).put({ bytes, kind, source: 'tests/acceptance/5909', redaction: 'complete', license: { name: 'test fixture', allows: [] } } as never);
    if (r.status !== 'stored') throw Error(`BLOCKED: the evidence store refused the maze's ${kind}: ${JSON.stringify(r)}`);
    return r.evidence.sha256;
  };
  const program = await put(readFileSync(MAZE_WASM), 'program');
  const hash = await put(Buffer.from(JSON.stringify(mazeDocument(program))), 'canvas.revision');
  const record = await openRecord({ path: join(w.root, 'ledger.db'), now: Date.now, evidence });
  const session = randomUUID();
  const ts = Date.now();
  try {
    await record.append({ writer: `mcp:${session}`, actor: 'you', scope: 'you', session, project: 'repo', agent: 'claude-code' } as never, {
      v: 2, id: ulid(ts), kind: 'doc.patched', ts, subject: `doc:${MAZE}`, evidence: [hash],
      data: { doc: `doc:${MAZE}`, rev: 1, patch: null, writer: 'agent', achieved: { created: {}, updated: 0, deleted: {}, unchanged: false }, hash, layer: `agent-${sha256(`layer:${session}`).slice(0, 12)}`, thread: session },
    } as never);
  } finally {
    await record.close();
  }
}

async function installThePlaytest(w: World): Promise<string> {
  const manifest = JSON.parse(readFileSync(join(PLAYTEST_DIR, 'deepbuild.json'), 'utf8')) as Line;
  const release = [{ id: String(manifest.id), version: String(manifest.version), digest: packageDigest(PLAYTEST_DIR) }];
  const record = await openRecord({ path: join(w.tmp, 'install', 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const supervisor = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
  const host = await openExtensionHost({ record, supervisor, trust: await openTrust({ record, now: Date.now }), home: w.root, release, now: Date.now });
  try {
    await host.ready();
    await host.install({ from: PLAYTEST_DIR, builtBy: null, grant: { docs: [MAZE] } });
  } finally {
    await host.close();
    await supervisor.close();
    await record.close();
  }
  const file = join(w.tmp, 'release.json');
  writeFileSync(file, `${JSON.stringify(release)}\n`);
  return file;
}

function cliWithTheRelease(w: World, releaseFile: string): string {
  const file = join(w.tmp, 'deep-hub.mjs');
  writeFileSync(file, `process.env.DEEP_HUB_TEST_RELEASE = ${JSON.stringify(releaseFile)};\nprocess.argv[1] = ${JSON.stringify(CLI)};\nawait import(${JSON.stringify(CLI)});\n`);
  return file;
}

function trustTheRepo(w: World): void {
  const trusted = { hasTrustDialogAccepted: true };
  writeFileSync(join(w.home, '.claude.json'), JSON.stringify({ projects: Object.fromEntries([realpathSync(join(w.tmp, 'repo')), ...w.trees].map((dir) => [dir, trusted])) }));
}

export interface Scene { w: World; log: Log; worker: Worker; hubPid: number }
export async function openScene(o: { gateRuns: number; plant?: string }): Promise<Scene> {
  const w = makeWorld([draft(PROMPT, [])]);
  commitTheSpec(w, o.gateRuns);
  trustTheRepo(w);
  await keepTheMaze(w);
  const hub = await startHub(w, o.plant, cliWithTheRelease(w, await installThePlaytest(w)));
  const log = await Log.open(hub);
  return { w, log, worker: await open(w, log), hubPid: hub.child.pid! };
}

export interface Listing { runs: { seed: number }[]; held_out?: HeldOut[] }
export interface Played { run: string; commit: string; outcome: string; listing: Listing }

async function listingOf(w: World, finished: Ev): Promise<Listing> {
  const store = await openEvidenceStore({ root: join(w.root, 'evidence'), readOnly: true });
  for (const entry of (finished.data.evidence ?? []) as string[]) {
    const bytes = await store.read(entry.replace(/^ev:/, '')).catch(() => undefined);
    const text = bytes && Buffer.from(bytes).toString('utf8');
    if (!text?.startsWith('{')) continue;
    try {
      const listing = JSON.parse(text) as Listing;
      if (Array.isArray(listing.runs)) return listing;
    } catch {
      continue;
    }
  }
  throw Error(`the playtest's run keeps no listing {runs, held_out} among its evidence: ${cut(JSON.stringify(finished.data))}`);
}

export async function playedBy(s: Scene, run: string): Promise<Played> {
  await s.log.until((events) => events.some((e) => e.kind === 'run.finished' && e.data.run === run));
  const of = (kind: string): Ev | undefined => s.log.events.find((e) => e.kind === kind && e.data.run === run);
  const finished = of('run.finished');
  if (!finished) throw Error(`the playtest's run ${run} never finished`);
  return { run, commit: String(of('run.started')!.data.commit), outcome: String(finished.data.outcome), listing: await listingOf(s.w, finished) };
}

export async function gatePlays(s: Scene, source: string, runs: number): Promise<Played[]> {
  const made: Claim = await claim(s.worker, s.log, source, { runs: 1 });
  const played = runsOf(s.log.events, made.claim).filter((r) => r.check.includes(CHECK));
  if (played.length < runs) throw Error(`the gate played ${CHECK} ${played.length} times on ${made.claim}, not ${runs}: ${made.outcome}, ${cut(made.text)}`);
  return Promise.all(played.slice(0, runs).map((r) => playedBy(s, r.run)));
}

export const heldOutSeeds = (p: Played): number[] => {
  if (!p.listing.held_out?.length) throw Error(`the gate's run ${p.run} lists no held-out runs: ${cut(JSON.stringify(p.listing))}`);
  return p.listing.held_out.map((h) => h.seed);
};

export function seedsFromTheCommitAlone(commit: string): number[] {
  const heldOut = Number(createHash('sha256').update(commit).digest().readBigUInt64BE(0) >> 11n);
  return Array.from({ length: HELD_OUT_RUNS }, (_, i) => runSeed(heldOut, i));
}
