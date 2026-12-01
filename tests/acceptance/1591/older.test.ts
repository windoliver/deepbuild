import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  AC, call, copyOf, deep, droppedColumns, eventIds, mismatches, olderFixtures, openAndClose, removeTemps, requireHubBuilt, requireRecordBuilt,
  shapeDiff, stopHub, tablesOf, tempDir, world, currentKinds, GENERATE, type Fixture, type Shape,
} from './fixtures.ts';

afterAll(() => removeTemps());

const opened = new Map<string, string>();
async function openedCopy(f: Fixture): Promise<string> {
  const path = copyOf(f.record);
  await openAndClose(path);
  opened.set(f.name, path);
  return path;
}

describe('the lane of fixture records from older builds', () => {
  // deadline: twelve records opened and compared, one at a time, bounded so a hang fails
  it(`${AC.opens} each fixture opens through the record, and its rows and counts match its recorded projection`, async () => {
    requireRecordBuilt();
    const fixtures = olderFixtures();
    const found: string[] = [];
    for (const f of fixtures) {
      const path = copyOf(f.record);
      const before = eventIds(path).size;
      try {
        await openAndClose(path);
      } catch (error) {
        found.push(`${f.name}: the record did not open: ${(error as Error).message}`);
        continue;
      }
      opened.set(f.name, path);
      if (eventIds(path).size !== before) found.push(`${f.name}: ${before} events before the open, ${eventIds(path).size} after`);
      found.push(...mismatches(f, path));
    }
    expect(found, `each fixture record opens to its recorded projection's rows and counts (${fixtures.length} fixtures: ${fixtures.map((f) => f.name).join(', ')})`).toEqual([]);
  }, 600_000);

  // deadline: a hub started and stopped on each fixture, each start bounded, so a hang fails
  it(`${AC.opens} each fixture opens with the hub, which answers the list's read the app makes and keeps every event`, async () => {
    requireRecordBuilt();
    requireHubBuilt();
    const fixtures = olderFixtures();
    const found: string[] = [];
    for (const f of fixtures) {
      const w = world(f.record);
      const ids = eventIds(copyOf(f.record));
      let pid: number | undefined;
      try {
        const started = await deep(w, ['hub', 'start', '--root', w.root], 120_000);
        if (started.code !== 0) {
          found.push(`${f.name}: deep hub start exited ${started.code}: ${started.said}`);
          continue;
        }
        const health = await call(w.root, 'hub.health', {}, 30_000);
        if (health.kind === 'answer' && Number.isInteger(health.result.pid)) pid = health.result.pid as number;
        const read = await call(w.root, 'rows.read', {}, 60_000);
        if (read.kind !== 'answer') found.push(`${f.name}: rows.read gave no answer: ${JSON.stringify(read).slice(0, 400)}`);
        else if (!Array.isArray(read.result.rows)) found.push(`${f.name}: rows.read answered without a list of rows: ${JSON.stringify(read.result).slice(0, 400)}`);
      } finally {
        await stopHub(w, pid);
      }
      const kept = eventIds(w.ledger);
      const lost = [...ids].filter((id) => !kept.has(id));
      if (lost.length) found.push(`${f.name}: the hub's record lost ${lost.length} of its ${ids.size} events, first ${lost[0]}`);
    }
    expect(found, `each fixture record opens with the hub (${fixtures.map((f) => f.name).join(', ')})`).toEqual([]);
  }, 1_200_000);

  // deadline: twelve records opened, bounded so a hang fails
  it(`${AC.dropped} no column a fixture recorded is gone once this build opens it; a dropped one is named with its fixture`, async () => {
    requireRecordBuilt();
    const found: string[] = [];
    for (const f of olderFixtures()) found.push(...droppedColumns(f, opened.get(f.name) ?? (await openedCopy(f))));
    expect(found, 'columns a fixture recorded that its open dropped, as <fixture>: <table>.<column>').toEqual([]);
  }, 600_000);

  // deadline: twelve records and one empty record opened, bounded so a hang fails
  it(`${AC.uncovered} the record's tables and kinds' schema versions this build has are those of a fixture; a change with no fixture is named`, async () => {
    requireRecordBuilt();
    const fixtures = olderFixtures();
    const fresh = join(tempDir(), 'fresh.db');
    await openAndClose(fresh);
    const tables: Record<string, string[]> = {};
    for (const t of tablesOf(fresh)) tables[t.name] = [...t.columns];
    for (const f of fixtures) {
      for (const t of tablesOf(opened.get(f.name) ?? (await openedCopy(f)))) {
        const have = tables[t.name];
        if (have) for (const c of t.columns) if (!have.includes(c)) have.push(c);
      }
    }
    const now: Pick<Shape, 'tables' | 'kinds'> = { tables: Object.fromEntries(Object.entries(tables).map(([name, columns]) => [name, columns.sort()])), kinds: currentKinds() };
    const covered = fixtures.find((f) => shapeDiff(f.shape, now).length === 0);
    const newest = fixtures[fixtures.length - 1]!;
    const changed = covered ? [] : shapeDiff(newest.shape, now);
    expect(changed, `this build's tables and kinds match no fixture's; what changed since the newest fixture, ${newest.name} (build ${newest.shape.commit}), needs a fixture of its own in the same change (${GENERATE.replace(' all', ' older <NN-name> worktree')})`).toEqual([]);
  }, 600_000);
});
