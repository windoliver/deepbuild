import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Obj = { [key: string]: Json };
export interface Fixture { name: string; document: Obj; sidecar: Obj }
export type Drawn = Record<string, string>;

const FLICKS = 705_600_000;
const TIMES = [0, FLICKS / 2];
const SESSION = 'sess-6297';
const documentId = (n: number): string => `01JB6297${String(n).padStart(18, '0')}`;

function run(bin: string, evidence: string, calls: Obj[], more: Obj = {}): Obj[] {
  const ran = spawnSync(bin, ['run'], { input: `${JSON.stringify({ evidence, ...more, calls })}\n`, encoding: 'utf8', maxBuffer: 2 ** 30 });
  if (ran.status !== 0) throw Error(`deep-show run exited ${ran.status ?? ran.signal}: ${ran.stdout?.slice(0, 1000)} ${ran.stderr?.slice(-2000)}`);
  const answer = JSON.parse(ran.stdout) as { ok: boolean; replies: Obj[] };
  if (!answer.ok || answer.replies.length !== calls.length) throw Error(`deep-show run refused the kit's calls: ${ran.stdout.slice(0, 1000)}`);
  return answer.replies;
}
function withEvidence<T>(use: (evidence: string) => T): T {
  const evidence = mkdtempSync(join(tmpdir(), 'deep-6297-kit-'));
  try { return use(evidence); } finally { rmSync(evidence, { recursive: true, force: true }); }
}

export const kitFixtures = (bin: string): Fixture[] => withEvidence((evidence) => (run(bin, evidence, [{ call: 'manifest' }])[0]!['fixtures'] as unknown as Fixture[]).filter((f) => f.document['items'] !== undefined));

export function kitFrames(bin: string, fixtures: Fixture[]): Drawn {
  const replies = withEvidence((evidence) => run(bin, evidence, fixtures.map((f) => ({ call: 'golden', fixture: f.name, backend: 'vello_cpu' }))));
  return Object.fromEntries(replies.map((r, i) => [fixtures[i]!.name, String(r['digest'] ?? r['probe'] ?? r['reason'] ?? r['code'])]));
}

export function playedFrames(bin: string, fixtures: Fixture[]): Drawn {
  return withEvidence((evidence) => {
    const ids = fixtures.map((_, i) => documentId(i));
    const calls = fixtures.flatMap((f, i): Obj[] => [
      { call: 'deep_show', session: SESSION, doc: ids[i]!, document: f.document, include: ['issues'] },
      ...TIMES.map((t): Obj => ({ call: 'eval', doc: ids[i]!, t, pixels: true })),
    ]);
    const replies = run(bin, evidence, calls, {
      sessions: { [SESSION]: { thread: 'thread-6297', name: 'An agent session', process: { pid: 4100, start: 1_000 } } }, processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1_000 }],
      panels: Object.fromEntries(ids.map((_, i) => [`p${i}`, { rect: [0, 0, 800, 600] }])), docs: Object.fromEntries(ids.map((id, i) => [id, { panel: `p${i}` }])),
    });
    const pictureOf = (reply: Obj): string => {
      const sha = (reply['snapshots'] as Obj[] | undefined)?.[0]?.['sha256'];
      if (typeof sha !== 'string') return String(reply['code'] ?? (reply['issues'] as Obj[] | undefined)?.[0]?.['code'] ?? reply['outcome']);
      return createHash('sha256').update(readFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)))).digest('hex');
    };
    const stride = 1 + TIMES.length;
    return Object.fromEntries(fixtures.flatMap((f, i) => TIMES.map((t, n) => [`${f.name} at ${t / FLICKS} s`, pictureOf(replies[i * stride + 1 + n]!)])));
  });
}

export function planted(fixture: Fixture): Fixture {
  const { path, value } = fixture.sidecar['twin'] as { path: string; value: Json };
  const document = structuredClone(fixture.document);
  const keys = path.split('/');
  const parent = keys.slice(0, -1).reduce((at, key) => at[key] as Obj, document);
  parent[keys.at(-1)!] = value;
  return { ...fixture, document };
}

export const isPicture = (drawn: string | undefined): boolean => /^[0-9a-f]{64}$/.test(drawn ?? '');
export const redrawn = (before: Drawn, after: Drawn): string[] => Object.keys(before).filter((name) => after[name] !== before[name]).map((name) => `${name}: ${before[name]} before, ${after[name] ?? 'nothing'} now`);
