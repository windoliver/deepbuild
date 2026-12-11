import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  CLI, DEEP_HOOK, REPO, Session, allEvents, askNamed, lockedFor, makeWorld, req, settle, startHub, stopHub, taskOf,
  type Draft, type Ev, type Hub, type World,
} from '../29/h-d.ts';

export const ID = '#1018.abe22ccf';
export const PROMPT = 'make the cart total take the discount off';
const FIX_FILE = 'src/cart.ts';
const BEFORE = 'return items.reduce((a, b) => a + b, 0);';
const AFTER = 'return items.reduce((a, b) => a + b, 0) - discount;';

export class Inconclusive extends Error {}
export const inconclusive = (why: string): never => { throw new Inconclusive(`INCONCLUSIVE: ${why}`); };
export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };

const keyFile = (k: number): string => `src/keys/k${String(k).padStart(3, '0')}.json`;
const checkFile = (k: number): string => `.deepbuild/checks/k${String(k).padStart(3, '0')}.sh`;
const checkLine = (k: number, holdMs: number): string =>
  `node -e "const t=Date.now();JSON.parse(require('node:fs').readFileSync('${keyFile(k)}','utf8'));while(Date.now()-t<${holdMs});"\n`;

export interface Sample { w: World; trees: string[]; keys: number }

function git(cwd: string, args: string[]): string {
  return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', '-c', 'user.name=T', '-c', 'user.email=t@example.test', ...args], { cwd, encoding: 'utf8' }).trim();
}

export function requireBuilt(): void {
  for (const [what, path] of [['the deep CLI (npm run build)', CLI], ['deep-hook (cargo build -p deep-hook)', DEEP_HOOK]] as const) {
    if (!existsSync(path)) blocked(`${what} is not built at ${path}`);
  }
}

export function makeSample(o: { keys: number; sessions: number; holdMs: number; audit: { rate: number; seed?: number } }): Sample {
  const draft: Draft = {
    ask: PROMPT,
    requirements: Array.from({ length: o.keys }, (_, i) => req(`R${i + 1}`, `key ${i + 1} reads its own file`, { check: checkFile(i + 1), on_base: 'passes' })),
    deliverables: [FIX_FILE],
    budget: null,
  };
  const w = makeWorld({ drafts: [draft] });
  writeFileSync(join(w.root, 'config.json'), `${JSON.stringify({ ...JSON.parse(readFileSync(join(w.root, 'config.json'), 'utf8')), audit: o.audit }, null, 2)}\n`);
  mkdirSync(join(w.repo, 'src/keys'), { recursive: true });
  writeFileSync(join(w.repo, FIX_FILE), `export function total(items: number[], discount: number): number {\n  ${BEFORE}\n}\n`);
  for (let k = 1; k <= o.keys; k++) {
    writeFileSync(join(w.repo, keyFile(k)), `{ "key": ${k} }\n`);
    writeFileSync(join(w.repo, checkFile(k)), checkLine(k, o.holdMs), { mode: 0o755 });
  }
  git(w.repo, ['add', '-A']);
  git(w.repo, ['commit', '-q', '-m', 'the sample keys']);
  const trees: string[] = [];
  for (let n = 1; n <= o.sessions; n++) {
    const tree = join(w.tmp, `w${n}`);
    git(w.repo, ['worktree', 'add', '-q', '-b', `worker-${n}`, tree, 'main']);
    trees.push(realpathSync(tree));
  }
  return { w, trees, keys: o.keys };
}

export async function withHub<T>(s: Sample, body: (hub: Hub) => Promise<T>): Promise<T> {
  const hub = await startHub(s.w);
  try {
    return await body(hub);
  } finally {
    await stopHub(hub);
  }
}

export interface Claimed { session: string; claim: string; claimedAt: number; verdictAt: number; verdict: string }

const ofClaim = (e: Ev, kind: string, claim: string): boolean => e.kind === kind && (e.subject === claim || e.data.claim === claim);

export async function claimFix(hub: Hub, s: Sample, tree: string, timeoutMs: number): Promise<Claimed> {
  const session = new Session({ ...s.w, repo: tree });
  await session.start();
  await session.typed(PROMPT);
  const opened = await settle(hub, (e) => {
    const ref = taskOf(askNamed(e, session, PROMPT));
    return ref !== undefined && lockedFor(e, ref).length > 0;
  }, 120_000);
  const ref = taskOf(askNamed(opened, session, PROMPT)) ?? blocked(`the prompt opened no task in ${tree}: ${hub.stderr().slice(-800)}`);
  await session.edit(FIX_FILE, BEFORE, AFTER);
  await session.stop('Done.');
  const claimOf = (events: readonly Ev[]): Ev | undefined => events.filter((e) => e.kind === 'claim.made' && e.data.task_ref === ref).at(-1);
  const events = await settle(hub, (e) => {
    const made = claimOf(e);
    return made !== undefined && e.some((x) => ofClaim(x, 'verdict.made', `claim:${made.id}`));
  }, timeoutMs);
  const made = claimOf(events) ?? blocked(`the stop in ${tree} made no claim for ${ref}: ${hub.stderr().slice(-800)}`);
  const claim = `claim:${made.id}`;
  const verdict = events.filter((x) => ofClaim(x, 'verdict.made', claim)).at(-1) ?? blocked(`${claim} reached no verdict within ${timeoutMs} ms`);
  return { session: session.id, claim, claimedAt: made.ts, verdictAt: verdict.ts, verdict: String(verdict.data.verdict ?? verdict.data.outcome ?? '') };
}

export interface Reading { source: string; value: number; unit: string; log_pos: number }

export async function readingsOf(hub: Hub): Promise<Reading[]> {
  return (await allEvents(hub)).filter((e) => e.kind === 'reading.recorded').map((e) => ({ source: String(e.data.source ?? ''), value: Number(e.data.value), unit: String(e.data.unit ?? ''), log_pos: e.log_pos }));
}

export const savedSlotTime = (r: Reading): boolean => /slot time/i.test(r.source) && /carr/i.test(r.source) && !/audit/i.test(r.source) && r.unit === 'ms';
export const auditSlotTime = (r: Reading): boolean => /slot time/i.test(r.source) && /audit/i.test(r.source) && r.unit === 'ms';
export const runsSaved = (r: Reading): boolean => /^runs saved/i.test(r.source) && r.unit === 'runs';
export const auditsRun = (r: Reading): boolean => /^audits run/i.test(r.source) && r.unit === 'runs';
export const total = (rs: readonly Reading[], which: (r: Reading) => boolean): number => rs.filter(which).reduce((sum, r) => sum + r.value, 0);

interface Bench {
  fingerprint: () => unknown;
  judgeLimit: (o: unknown) => { status: string; reason?: string };
  idleMark: () => unknown;
  idleSince: (mark: unknown) => number | null;
}
export const bench = async (): Promise<Bench> => (await import(pathToFileURL(join(REPO, 'scripts/benchmark.mjs')).href)) as Bench;

export function p95(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(0.95 * sorted.length) - 1)]!;
}
