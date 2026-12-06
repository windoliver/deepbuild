import { afterAll, describe, expect, it } from 'vitest';
import { AC, TIMEOUT, blocked, cleanup, liveHarness, type Ev } from '../687/helpers.ts';

const ID = AC[1];
afterAll(cleanup);

const REVISION_LINE = /^(doc:\S+)@\d+ \S+$/;

function presentedRevisions(events: readonly Ev[]): { docs: Set<string>; revisions: Set<string> } {
  const shown = events.filter((e) => e.kind === 'doc.patched');
  if (!shown.length) blocked('the record holds no doc.patched: the piece was never presented by deep_show');
  return {
    docs: new Set(shown.map((e) => String(e.subject))),
    revisions: new Set(shown.map((e) => `${String(e.subject)}@${String(e.data['rev'])} ${String(e.data['hash'])}`)),
  };
}

function findingsOf(e: Ev): string[] {
  return Array.isArray(e.data['findings']) ? e.data['findings'].map(String) : [];
}

function revisionLinesOn(findings: readonly string[], docs: ReadonlySet<string>): string[] {
  return findings.filter((f) => { const m = REVISION_LINE.exec(f); return m !== null && docs.has(m[1]!); });
}

function recordFailures(events: readonly Ev[]): string[] {
  const { docs, revisions } = presentedRevisions(events);
  const onDoc = events.filter((e) => e.kind === 'run.finished' && revisionLinesOn(findingsOf(e), docs).length > 0);
  const failures: string[] = [];
  if (!onDoc.length) failures.push(`no check run on ${[...docs].join(', ')} is recorded with its revision line among its findings`);
  for (const r of onDoc) {
    const what = `the check ${String(r.data['check'])} (run ${String(r.data['run'])})`;
    if (r.data['outcome'] !== 'passed') failures.push(`${what} recorded ${String(r.data['outcome'])}: ${JSON.stringify(findingsOf(r)).slice(0, 600)}`);
    const lines = revisionLinesOn(findingsOf(r), docs);
    const others = findingsOf(r).filter((f) => !lines.includes(f));
    if (others.length) failures.push(`${what} recorded findings other than the document's revision: ${JSON.stringify(others).slice(0, 600)}`);
    for (const l of lines) if (!revisions.has(l)) failures.push(`${what} names ${l}, a revision no doc.patched in the record holds`);
  }
  return failures;
}

describe(`${ID} the scripted Claude Code session presents the lesson and its document checks pass on the record`, () => {
  it(`${ID} the session ends with the piece presented and every document check on it recorded with no error, read from the hub's record`, async () => {
    const { events } = await liveHarness();
    expect(recordFailures(events), 'the record of the session: the piece presented, its checks passed on a presented revision').toEqual([]);
  }, TIMEOUT);

  it(`${ID} a session whose piece was never presented reads BLOCKED, never PASS`, async () => {
    const { line } = await liveHarness('never_presented');
    expect(line['verdict'], `the harness's run line on a session that never presents: ${JSON.stringify(line).slice(0, 800)}`).toBe('BLOCKED');
  }, TIMEOUT);
});
