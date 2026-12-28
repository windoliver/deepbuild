import type { Connection, EventInput, RecordStore } from '@deepbuild/record';
import { letters, type Obj } from './hub-shared.js';
import { refuse, Refused, refusal, ulid } from './wire.js';

export interface PlantedVerdictPorts {
  raw: RecordStore['raw'];
  agentOf: (session: string) => string | undefined;
  connection: (writer: string, extra: Partial<Connection>) => Connection;
  append: (connection: Connection, input: EventInput) => Promise<unknown>;
  now: () => number;
  expected: Map<string, number>;
}

export async function plantedVerdict(o: PlantedVerdictPorts, params: Obj): Promise<Obj> {
  const session = typeof params.session === 'string' ? params.session : undefined;
  const claim = typeof params.claim === 'string' && /^claim:[0-9A-Za-z]+$/.test(params.claim) ? params.claim : undefined;
  if (!session || !claim) throw refuse('type', '/params', 'Name the session and the claim (claim:<id>).', params);
  const [row] = (await o.raw(`SELECT commit_sha FROM claims WHERE id = ?`, [claim.slice(6)])) as { commit_sha: string | null }[];
  if (!row) throw new Refused(refusal('not_found', '/params/claim', `No claim ${claim} in the record.`, claim));
  const commit = row.commit_sha && /^[0-9a-f]{40}$/.test(row.commit_sha) ? row.commit_sha : '0'.repeat(40);
  const agent = o.agentOf(session) ?? 'claude-code';
  const core = o.connection('core', { session, agent });
  const ran = Array.isArray(params.ran) ? (params.ran as { check: string; outcome: string }[]) : [];
  const running = Array.isArray(params.running) ? (params.running as { check: string; about_s: number }[]) : [];
  const started = async (check: string): Promise<string> => {
    const ts = o.now();
    const run = `run:${ulid(ts)}`;
    await o.append(core, { v: 1, id: ulid(ts), kind: 'run.started', ts, subject: run, data: { run, check, claim, commit } });
    return run;
  };
  for (const r of ran) {
    const run = await started(r.check);
    const ts = o.now();
    await o.append(core, { v: 1, id: ulid(ts), kind: 'run.finished', ts, subject: run, data: { run, outcome: r.outcome, tests_run: 1, passed: r.outcome === 'passed' ? 1 : 0, runs: 1, evidence: [], check: r.check, assertion: null, expected: null, actual: null, step: null, points_to: null, findings: [], environment: 'test' } });
  }
  for (const r of running) o.expected.set(await started(r.check), Number(r.about_s));
  const outcome = params.outcome;
  if (typeof outcome !== 'string') return { planted: true, verdict: null };
  const reqs = (Array.isArray(params.requirements) ? (params.requirements as Obj[]) : []).map((r) => ({
    req: String(r.req), outcome: String(r.outcome), check: String(r.check ?? 'unit'), depth: 'unit', oracle: 'code', runs: { clean: 0, needed: 0, counted: [] },
    smallest: typeof r.smallest === 'string' ? r.smallest : null, points_to: typeof r.points_to === 'string' ? r.points_to : null, evidence: [], proof: 'test_run',
  }));
  const failing = reqs.find((r) => r.outcome === outcome && r.smallest);
  const ts = o.now();
  const id = ulid(ts);
  const verdict = `verdict:${id}`;
  await o.append(core, {
    v: 1, id, kind: 'verdict.made', ts, subject: claim,
    data: { outcome, verdict, claim, reasons: [], requirements: reqs, smallest: failing?.smallest ?? null, points_to: failing?.points_to ?? null, commit, key: { commit, doc_revisions: [], check_digests: [], state_digests: [], environment: 'test', tools: [] } },
  });
  if (outcome === 'FAIL' && typeof params.round === 'number') {
    const at = o.now();
    await o.append(core, { v: 1, id: ulid(at), kind: 'claim.sent_back', ts: at, subject: claim, data: { claim, verdict, round: params.round, to: `session:${letters(session)}` } });
  }
  return { planted: true, verdict };
}
