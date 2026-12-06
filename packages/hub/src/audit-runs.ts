import type { RecordedRun } from '@deepbuild/gate';
import type { Audits } from './audits.js';
import type { CarryReadings } from './carry-readings.js';
import type { Claim, Entry } from './gate-runner.js';
import type { Group, SharedRuns, Source } from './shared-runs.js';

export interface Auditor { audits: Audits; readings: CarryReadings; records: Map<string, RecordedRun>; shared: SharedRuns; claimOf: (claim: string) => Claim | undefined; rejudge: (id: string, from: string) => Promise<void> }

export async function audited(a: Auditor, c: Claim, e: Entry, g: Group): Promise<void> {
  for (const run of [...e.runs, ...e.variants ?? []]) a.audits.runs.add(run);
  const carried = (a.shared.group(g.id)?.runs ?? []).filter((s) => s.claim !== c.claim && !s.withheld).map((s) => ({ run: s.run, record: a.records.get(s.run) }));
  const f = a.audits.differs(e.check.check, carried, a.records.get(e.runs.at(-1) ?? ''));
  await Promise.all([a.readings.reading(c.repo, 'audits run', 1, 'runs'), ...e.runs.map((run) => a.readings.took(c.repo, run, 'slot time audits took'))]);
  if (!f) return;
  a.audits.found.set(g.id, f);
  await a.readings.reading(c.repo, f.paths?.length ? 'key faults found by audits' : 'differences found by audits', 1, 'runs');
  if (!f.paths?.length) return;
  const repo = await c.repo; a.audits.fault(repo, f);
  for (const k of a.shared.every()) if (await a.claimOf(k.runs[0]?.claim ?? '')?.repo === repo && !a.audits.withdrawn.has(k.id) && a.audits.barred(repo, k)) await a.rejudge(k.id, c.claim);
}
export async function auditedBase(a: Auditor, c: Claim, check: string, carried: Source, run: string): Promise<void> {
  a.audits.runs.add(run);
  await Promise.all([a.readings.reading(c.repo, 'audits run', 1, 'runs'), a.readings.took(c.repo, run, 'slot time audits took')]);
  if (a.audits.differs(check, [{ run: carried.run, record: a.records.get(carried.run) }], a.records.get(run))) await a.readings.reading(c.repo, 'differences found by audits', 1, 'runs');
}
