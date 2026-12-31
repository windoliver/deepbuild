// The retention pass (design: Evidence): evidence leaves after its retention unless a decision, verdict, claim or open
// ask cites it, an archive event links it or a recorded revision names it (0184); snapshots nothing holds go (#31).
import { readdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { sha256Hex } from '@deepbuild/contracts';
import { EvidenceError, type EvidenceStore } from '@deepbuild/evidence';
import type { Checkouts } from '@deepbuild/gate';

interface RetentionOptions {
  evidence: string;
  now(): number;
  raw(query: string, values?: readonly string[]): Promise<unknown[]>;
  store: EvidenceStore;
  checkouts: Checkouts;
  /** Of the files `among` names, those decisions, verdicts, notices and state reads cite, as the extension host reads them. */
  cited(among: readonly string[]): Promise<Set<string>>;
  /** The planted wrong program: nothing is cited, so nothing is kept. */
  keepNothing: boolean;
  /** Records each file the pass removed. */
  removed(sha256: string): Promise<void>;
}

/**
 * The retention pass: keeps the files decisions and verdicts cite, the transcripts transcript.archived links and the
 * CI logs ci.archived links, which outlive the forge's own retention only if ours keeps them.
 */
export async function retain(o: RetentionOptions): Promise<void> {
  const held = await snapshotEvidence(o).catch(() => undefined);
  const among = JSON.stringify([...new Set([...o.store.expiring(), ...(held?.shas ?? [])])]);
  const cites = async (kinds: string) => ((await o.raw(`SELECT hash FROM cites WHERE hash IN (SELECT value FROM json_each(?)) AND kind IN (${kinds})`, [among])) as { hash: string }[]).map((r) => r.hash);
  const cited = o.keepNothing ? new Set<string>() : await o.cited(JSON.parse(among) as string[]);
  if (!o.keepNothing) for (const sha of [...await cites("'reading.recorded'"), ...await claimedOrAsked(o, among)]) cited.add(sha);
  const archived = new Set(await cites("'transcript.archived', 'ci.archived'"));
  if (!o.keepNothing) for (const sha of await namedByRevisions(o, o.store.expiring().filter((sha) => !cited.has(sha) && !archived.has(sha)))) archived.add(sha);
  const removed = new Set<string>();
  for (const name of await readdir(o.evidence, { recursive: true })) {
    if (!/^[0-9a-f]{2}[\\/][0-9a-f]{62}(?:\.zst|\.parts)?$/.test(name)) continue;
    const path = join(o.evidence, name);
    const mtime = await stat(path).then((s) => s.mtimeMs, () => Infinity);
    if (o.now() - mtime <= 30 * 86_400_000) continue;
    await rm(path, { force: true });
    removed.add(name.slice(0, 2) + name.slice(3, 65));
  }
  for (const sha256 of removed) await o.removed(sha256).catch(() => undefined);
  if (held) await pruneSnapshots(o, cited, held.rows).catch(() => undefined);
}

async function claimedOrAsked(o: RetentionOptions, among: string): Promise<string[]> {
  const rows = (await o.raw(`SELECT j.value AS hash FROM events e, json_each(e.evidence) j WHERE e.kind IN ('claim.made', 'ask.created', 'start.approval', 'work.compared', 'goal.locked') AND e.evidence IS NOT NULL
    AND j.value IN (SELECT value FROM json_each(?)) AND (e.kind != 'ask.created' OR e.id IN (SELECT id FROM asks WHERE status IN ('open', 'later')))`, [among])) as { hash: string }[];
  return rows.map((r) => r.hash);
}

async function namedByRevisions(o: RetentionOptions, leaving: readonly string[]): Promise<readonly string[]> {
  if (!leaving.length) return [];
  const rows = (await o.raw("SELECT DISTINCT j.value AS hash FROM events e, json_each(e.evidence) j WHERE e.kind = 'doc.patched' AND e.evidence IS NOT NULL")) as { hash: string }[];
  const recorded = new Set(rows.map((r) => r.hash));
  const named = new Set(recorded);
  for (const sha of named) {
    const names = await namesIn(o.store, sha, recorded.has(sha));
    if (!names) {
      process.stderr.write(`deep hub: the retention pass let nothing go: ${sha}, which a document's revision names, can't be read\n`);
      return leaving;
    }
    for (const name of names) named.add(name);
  }
  return leaving.filter((sha) => named.has(sha));
}

async function namesIn(store: EvidenceStore, sha: string, isRevision: boolean): Promise<Set<string> | undefined> {
  const names = new Set<string>();
  let tail: string | undefined;
  try {
    for await (const bytes of store.chunks(sha)) {
      const text = Buffer.from(bytes).toString('latin1');
      if (tail === undefined && !isRevision && !/^\s*[[{]/.test(text)) break;
      const read = (tail ?? '') + text;
      for (const [name] of read.matchAll(/[0-9a-f]{64}/g)) names.add(name);
      tail = read.slice(-63);
    }
    return names;
  } catch (error) {
    return await holdsNoFile(store, sha, error) ? names : undefined;
  }
}

async function holdsNoFile(store: EvidenceStore, sha: string, error: unknown): Promise<boolean> {
  if (!(error instanceof EvidenceError)) return false;
  if (error.code !== 'corrupt') return true;
  const isGone = (error.cause as NodeJS.ErrnoException | undefined)?.code === 'ENOENT';
  return isGone && !await store.get(sha).then(Boolean, () => true);
}

type Held = { sha: string | null; evidence: string }[];
async function snapshotEvidence(o: RetentionOptions): Promise<{ rows: Held; shas: string[] }> {
  const runs = (await o.raw('SELECT commit_sha AS sha, evidence FROM runs WHERE evidence IS NOT NULL')) as Held;
  const verdicts = (await o.raw("SELECT json_extract(data, '$.commit') AS sha, evidence FROM events WHERE kind = 'verdict.made' AND evidence IS NOT NULL")) as Held;
  const rows = [...runs, ...verdicts];
  return { rows, shas: rows.flatMap((r) => JSON.parse(r.evidence) as string[]) };
}
/**
 * Lets go of the snapshots nothing holds (#31): an open claim's (no verdict, its task not closed), an open ask's, and
 * any with evidence a verdict or decision cites. Empty output is one hash for every run, so it holds none.
 */
async function pruneSnapshots(o: RetentionOptions, cited: ReadonlySet<string>, held: Held): Promise<void> {
  const open = (await o.raw('SELECT DISTINCT r.commit_sha AS sha FROM runs r JOIN claims c ON c.id = r.claim_id LEFT JOIN tasks t ON t.task_ref = c.subject_ref WHERE c.verdict_id IS NULL AND t.closed IS NULL')) as { sha: string | null }[];
  const asks = (await o.raw("SELECT pinned_to FROM asks WHERE status IN ('open', 'later')")) as { pinned_to: string | null }[];
  const empty = sha256Hex(new Uint8Array());
  const pins = asks.flatMap((a) => { const pin = JSON.parse(a.pinned_to ?? 'null') as { kind: string; ref: string } | null; return pin?.kind === 'commit' ? [pin.ref] : []; });
  await o.checkouts.prune({
    open_claims: open.flatMap((r) => (r.sha ? [r.sha] : [])), open_asks: pins,
    kept_evidence: held.flatMap((r) => (r.sha && (JSON.parse(r.evidence) as string[]).some((sha) => sha !== empty && cited.has(sha)) ? [{ snapshot: r.sha, behind_decision: true }] : [])),
  });
}
