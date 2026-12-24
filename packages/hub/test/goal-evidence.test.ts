import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import type { JsonValue } from '@deepbuild/contracts';
import { openEvidenceStore } from '@deepbuild/evidence';
import { citedEvidence } from '@deepbuild/extension-host';
import type { Checkouts } from '@deepbuild/gate';
import { openRecord, ulid } from '@deepbuild/record';
import { retain } from '../src/retention.js';

const fixture = (name: string): { v: number; kind: string; subject: string; data: JsonValue } => JSON.parse(readFileSync(new URL(`../../contracts/fixtures/${name}/01.json`, import.meta.url), 'utf8')) as { v: number; kind: string; subject: string; data: JsonValue };

it("a run's reference and its approved checks outlive the retention pass that removes a file nothing cites", async () => {
  const dir = mkdtempSync(join(tmpdir(), 'goal-evidence-'));
  let at = Date.UTC(2026, 11, 22);
  const now = (): number => ++at;
  const store = await openEvidenceStore({ root: join(dir, 'evidence'), now });
  const record = await openRecord({ path: join(dir, 'record.db'), now, evidence: store });
  try {
    const put = async (text: string): Promise<string> => {
      const stored = await store.connect({ role: 'deepbuild', via: 'job' }).put({ bytes: new TextEncoder().encode(text), kind: 'file', source: 'test', redaction: 'complete', license: { name: 'session', allows: [] } });
      if (stored.status !== 'stored') throw Error(stored.reason);
      return stored.evidence.sha256;
    };
    for (const name of ['start.approval@5', 'work.compared@1', 'goal.locked@1']) {
      const { v, kind, subject, data } = fixture(name);
      await record.append({ writer: 'core', actor: 'you', scope: 'you' }, { v, id: ulid(now()), kind, subject, ts: now(), data, evidence: [await put(`what ${name} cites\n`)] });
    }
    const uncited = await put('a file nothing cites\n');
    at += 100 * 86_400_000;
    const removed: string[] = [];
    await retain({
      raw: (query, values) => record.raw(query, values), store, checkouts: { prune: async () => ({ removed: [] }) } as unknown as Checkouts,
      cited: (among) => citedEvidence(record, now(), among), keepNothing: false, removed: async (sha256) => void removed.push(sha256),
    });
    expect(removed).toEqual([uncited]);
  } finally {
    await record.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
