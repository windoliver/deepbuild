import { appendFileSync, readFileSync } from 'node:fs';
import { afterAll, expect, test } from 'vitest';
import { archivedOf, claudeTranscript, copyText, dataOf, hookIn, openArchiveOn, openWorld, redacted, removeTemps, ulid } from '../../../tests/acceptance/20/helpers.ts';

afterAll(removeTemps);
test('a tail opening a key waits while the session runs and is copied as ingestion scrubs it once the session ends', async () => {
  const w = await openWorld();
  try {
    const t = claudeTranscript(w.env, [{ uuid: 'm1', role: 'user', text: 'public first line' }]);
    const before = readFileSync(t.path, 'utf8');
    appendFileSync(t.path, `-----BEGIN RSA ${'PRIVATE'} KEY-----\n${Array.from({ length: 6 }, (_, k) => `syntheticEndedKeyLine${k}`.padEnd(64, 'x')).join('\n')}\n`);
    const archive = await openArchiveOn(w);
    const newest = async () => copyText(w.store, String(dataOf((await archivedOf(w.record, t.id)).at(-1)!).evidence));
    await archive.pass();
    await archive.pass();
    expect(await newest()).toBe(redacted(before));
    const at = w.clock.now();
    await w.record.append(hookIn(t.id, 'claude'), { v: 1, id: ulid(at), kind: 'session.end', ts: at, data: { reason: 'other' } });
    await archive.pass();
    expect(await newest()).toBe(redacted(readFileSync(t.path, 'utf8')));
  } finally { await w.close(); }
}, 120_000);
