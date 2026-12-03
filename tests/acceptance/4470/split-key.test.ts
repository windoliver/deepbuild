import { appendFileSync, readFileSync } from 'node:fs';
import { afterAll, expect, it } from 'vitest';
import { archivedOf, claudeTranscript, copyText, dataOf, openArchiveOn, openWorld, redacted, removeTemps, type World } from '../20/helpers.ts';

const AC = '#4470.c1a7eff1';

afterAll(removeTemps);

const marker = (edge: string) => `-----${edge} RSA ${'PRIVATE'} KEY-----`;
const bodyLine = (k: number) => `${k === 0 ? 'MIIE' : ''}${`fakeTestOnlyLine${String(k).padStart(2, '0')}notReal`.repeat(4)}`.slice(0, 64);
const BODY = Array.from({ length: 20 }, (_, k) => bodyLine(k));
const FIRST = BODY.slice(0, 10);
const REST = BODY.slice(10);

async function storedTexts(w: World, id: string): Promise<{ where: string; text: string }[]> {
  const out: { where: string; text: string }[] = [];
  for (const [n, e] of (await archivedOf(w.record, id)).entries()) {
    for (const sha of new Set([...e.evidence, String(dataOf(e).evidence)])) out.push({ where: `transcript.archived #${n + 1}, evidence ${sha.slice(0, 12)}`, text: await copyText(w.store, sha) });
  }
  return out;
}

it(`${AC} a key whose BEGIN line and first base64 lines arrive in pass 1, read again by passes over the unchanged bytes, and whose rest and END line arrive in pass 2, is redacted whole with 0 raw base64 key lines in any stored part of any pass`, async () => {
  const w = await openWorld();
  try {
    const t = claudeTranscript(w.env, [{ uuid: 'm1', role: 'user', text: 'public first line' }]);
    appendFileSync(t.path, `${marker('BEGIN')}\n${FIRST.map((l) => `${l}\n`).join('')}`);
    const archive = await openArchiveOn(w);
    await archive.pass();
    await archive.pass();
    await archive.pass();
    appendFileSync(t.path, `${REST.map((l) => `${l}\n`).join('')}${marker('END')}\nfinished\n`);
    await archive.pass();
    await archive.pass();
    const source = readFileSync(t.path, 'utf8');
    const expected = redacted(source);
    expect(BODY.filter((l) => expected.includes(l)), 'the ingestion scrub of the whole transcript leaves no base64 key line').toEqual([]);
    const stored = await storedTexts(w, t.id);
    expect(stored.length, 'the archive stored copies of the transcript').toBeGreaterThan(0);
    const leaks = stored.flatMap(({ where, text }) => BODY.flatMap((l, k) => (text.includes(l) ? [`${where}: base64 key line ${k + 1}`] : [])));
    expect(leaks, 'raw base64 key lines found in stored parts').toEqual([]);
    const copies = await archivedOf(w.record, t.id);
    expect(await copyText(w.store, String(dataOf(copies.at(-1)!).evidence)), 'the newest copy reads back as the whole transcript, redacted').toBe(expected);
  } finally { await w.close(); }
}, 120_000);
