import { afterAll, describe, expect, it } from 'vitest';
import { AC, TIMEOUT, blocked, cleanup, liveHarness, type Ev } from './helpers.ts';

const ID = AC[1];
afterAll(cleanup);

function recordFailures(events: readonly Ev[]): string[] {
  const shown = events.filter((e) => e.kind === 'doc.patched');
  if (!shown.length) blocked('the record holds no doc.patched: the piece was never presented by deep_show');
  const docs = new Set(shown.map((e) => String(e.subject)));
  const finished = events.filter((e) => e.kind === 'run.finished');
  const onDoc = finished.filter((e) => (Array.isArray(e.data['evidence']) ? e.data['evidence'] : []).some((x: unknown) => typeof x === 'string' && [...docs].some((d) => x.startsWith(`${d}@`))));
  const failures: string[] = [];
  if (!onDoc.length) failures.push(`no check run on ${[...docs].join(', ')} is recorded`);
  for (const r of onDoc) {
    if (r.data['outcome'] !== 'passed') failures.push(`the check ${String(r.data['check'])} on ${JSON.stringify(r.data['evidence'])} recorded ${String(r.data['outcome'])}`);
    const findings = Array.isArray(r.data['findings']) ? r.data['findings'] : [];
    if (findings.length) failures.push(`the check ${String(r.data['check'])} recorded findings: ${JSON.stringify(findings).slice(0, 600)}`);
  }
  return failures;
}

describe(`${ID} the scripted Claude Code session presents the lesson and its document checks pass on the record`, () => {
  it(`${ID} the session ends with the piece presented and every document check on it recorded with no error, read from the hub's record`, async () => {
    const { events } = await liveHarness();
    expect(recordFailures(events), 'the record of the session: the piece presented, its checks passed').toEqual([]);
  }, TIMEOUT);

  it(`${ID} a session whose piece was never presented reads BLOCKED, never PASS`, async () => {
    const { line } = await liveHarness('never_presented');
    expect(line['verdict'], `the harness's run line on a session that never presents: ${JSON.stringify(line).slice(0, 800)}`).toBe('BLOCKED');
  }, TIMEOUT);
});
