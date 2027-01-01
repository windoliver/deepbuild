import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gitEnv } from '@deepbuild/gate';
import type { ReportChange } from './comment.js';
import { isObj, repoOf, type Obj } from './pushes.js';

type Raw = (query: string, params?: (string | number | null)[]) => Promise<unknown[]>;
type Evidence = ReportChange['evidence'][number];
type Check = ReportChange['checks'][number];
type Held = (sha: string) => Promise<{ path: string; allows: Evidence['license']['allows'] } | undefined>;
interface Kept { sealed?: true; parts?: readonly string[]; license: { allows: Evidence['license']['allows'] } }
export interface Store { get(sha: string): Promise<Kept | undefined> }
export const heldIn = (store: Store, dir: string): Held => async (sha) => {
  const kept = await store.get(sha);
  const path = join(dir, sha.slice(0, 2), sha.slice(2));
  return kept && !kept.sealed && !kept.parts && existsSync(path) ? { path, allows: kept.license.allows } : undefined;
};

const VERDICTS: readonly ReportChange['verdict'][] = ['PASS', 'FAIL', 'INCONCLUSIVE', 'BLOCKED', 'INVALID'];
const ORACLES: readonly Check['oracle'][] = ['code', 'model', 'person'];
const ORIGINS: readonly Evidence['origin'][] = ['deepbuild', 'you', 'agent'];
const REDACTIONS: readonly Evidence['redaction'][] = ['complete', 'incomplete', 'unknown'];
const parsed = (text: unknown): unknown => { try { return typeof text === 'string' ? JSON.parse(text) : text; } catch { return undefined; } };
const objects = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter(isObj) : []);
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : []);
const text = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const oneOf = <T extends string>(list: readonly T[], v: unknown, otherwise: T): T => (list.includes(v as T) ? v as T : otherwise);
const kindOf = (kind: string, type: string): Evidence['kind'] | undefined =>
  type === 'png' || type === 'jpeg' ? 'screenshot' : type === 'mp4' || type === 'webm' ? 'video' : kind.includes('trace') ? 'trace' : type === 'text' ? 'log' : undefined;
const originOf = (cwd: string): Promise<string> => new Promise((done) => {
  execFile('git', ['-C', cwd, 'remote', 'get-url', 'origin'], { env: gitEnv(), encoding: 'utf8', timeout: 10_000 }, (error, out) => done(error ? '' : repoOf(out.trim()) ?? ''));
});

export async function changeOf(raw: Raw, claim: string, held: Held): Promise<ReportChange | undefined> {
  const id = claim.replace(/^claim:/, '');
  const [c] = await raw(`SELECT c.subject_ref AS task, c.commit_sha AS commit_sha, s.worktree AS worktree FROM claims c LEFT JOIN sessions s ON s.id = c.session_id WHERE c.id = ?`, [id]) as { task: string | null; commit_sha: string | null; worktree: string | null }[];
  if (!c) return undefined;
  const [v] = await raw(`SELECT outcome, reasons, requirements, commit_sha, (SELECT json_extract(e.data, '$.unproven') FROM events e WHERE e.id = verdicts.id) AS unproven FROM verdicts WHERE claim_id = ? ORDER BY created DESC LIMIT 1`, [id]) as { outcome: string; reasons: string | null; requirements: string | null; commit_sha: string | null; unproven: string | null }[];
  const [d] = c.task ? await raw(`SELECT requirements FROM definitions WHERE task_ref = ?`, [c.task]) as { requirements: string | null }[] : [];
  const untasked = !v && c.task?.startsWith('session:') && !(await raw(`SELECT 1 FROM tasks WHERE task_ref = ? LIMIT 1`, [c.task])).length ? `: it waits on the definition of ${c.task}, which no task names` : '';
  const open = c.task ? await raw(`SELECT text FROM open_items WHERE closed IS NULL AND task_ref = ? ORDER BY opened`, [c.task]) as { text: string }[] : [];
  const runs = await raw(`SELECT check_id, step, evidence FROM runs WHERE claim_id = ? ORDER BY started`, [id]) as { check_id: string | null; step: string | null; evidence: string | null }[];
  const requirements = objects(parsed(v?.requirements));
  const sentences = new Map(objects(parsed(d?.requirements)).map((r) => [String(r.id), String(r.text)]));
  const cited = [...new Set([...requirements.flatMap((r) => strings(r.evidence)), ...runs.flatMap((r) => strings(parsed(r.evidence)))])];
  const rows = cited.length ? await raw(`SELECT hash, kind, type, origin, redaction, license, step_times FROM evidence WHERE hash IN (${cited.map(() => '?').join(', ')})`, cited) as { hash: string; kind: string; type: string; origin: string; redaction: string; license: string; step_times: string | null }[] : [];
  const kinds = new Map(rows.map((r) => [r.hash, r.kind]));
  const evidence: Evidence[] = [];
  for (const r of rows) {
    const kind = kindOf(r.kind, r.type);
    const file = kind ? await held(r.hash) : undefined;
    if (!kind || !file) continue;
    evidence.push({ sha256: r.hash, kind, path: file.path, origin: oneOf(ORIGINS, r.origin, 'agent'), redaction: oneOf(REDACTIONS, r.redaction, 'unknown'), license: { name: r.license, allows: file.allows } });
  }
  const video = rows.find((r) => kindOf(r.kind, r.type) === 'video' && evidence.some((e) => e.sha256 === r.hash));
  const steps = objects(parsed(video?.step_times));
  const startOf = (step: string | null): number | null => { const s = steps.find((t) => t.step === step); return typeof s?.start_ms === 'number' ? s.start_ms : null; };
  const kept = new Set(evidence.map((e) => e.sha256));
  const checks: Check[] = requirements.map((r) => {
    const reqId = String(r.req ?? '').split('#').at(-1) ?? '';
    const own = strings(r.evidence);
    const shots = own.filter((sha) => kept.has(sha) && evidence.find((e) => e.sha256 === sha)?.kind === 'screenshot');
    const ran = runs.find((x) => x.check_id === r.check && x.step);
    const visual = r.proof === 'journey' && own.some((sha) => kinds.get(sha)?.startsWith('journey.screen'));
    return {
      id: text(r.check) ?? reqId, oracle: oneOf(ORACLES, r.oracle, 'code'), outcome: String(r.outcome ?? ''), message: text(r.smallest),
      screenshot: shots.find((sha) => kinds.get(sha) === 'journey.end-state') ?? shots[0] ?? null, box: null, atMs: startOf(ran?.step ?? null), ...(visual ? { visual } : {}),
    };
  });
  const commit = v?.commit_sha ?? c.commit_sha ?? '';
  const outcome = oneOf(VERDICTS, v?.outcome, 'INCONCLUSIVE');
  const readouts = new Map<string, string>();
  for (const r of runs) for (const sha of strings(parsed(r.evidence))) if (kinds.get(sha) === 'check.readout' && r.check_id) readouts.set(r.check_id, sha);
  const read: string[] = [];
  for (const [check, sha] of readouts) {
    const file = await held(sha);
    if (file) read.push(...readFileSync(file.path, 'utf8').split('\n').filter(Boolean).map((line) => `${check}: ${line}`));
  }
  return {
    change: `claim:${id}`, repo: c.worktree ? await originOf(c.worktree) : '', commit, verdict: outcome,
    openItems: open.map((o) => o.text),
    maps: requirements.flatMap((r) => { const sentence = sentences.get(String(r.req ?? '').split('#').at(-1) ?? ''); return sentence ? [{ change: text(r.check) ?? String(r.req), sentence }] : []; }),
    checks, pageText: [], evidence,
    receipt: [
      `${outcome} on ${commit || 'no commit'}${v ? '' : `: no verdict in the record yet${untasked}`}`,
      ...strings(parsed(v?.reasons)),
      ...objects(parsed(v?.unproven)).map((u) => `${String(u.doc)}: ${String(u.entry)} may be older than ${String(u.input)}, which it was made from`),
      ...read,
      ...requirements.map((r) => `${String(r.req ?? '')}: ${String(r.outcome ?? '')} by ${text(r.check) ?? 'no check'} (${String(r.oracle ?? '')})${text(r.smallest) ? `, smallest ${String(r.smallest)}` : ''}${text(r.points_to) ? ` at ${String(r.points_to)}` : ''}`),
    ],
  };
}
