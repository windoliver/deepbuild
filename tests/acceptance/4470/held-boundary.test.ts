import { appendFileSync, writeFileSync } from 'node:fs';
import { afterAll, expect, it } from 'vitest';
import { PART } from '../../../packages/archive/src/copy.ts';
import { archivedOf, claudeLine, claudeTranscript, copyText, dataOf, mulberry32, openArchiveOn, openWorld, redacted, removeTemps, word, type Transcript, type World } from '../20/helpers.ts';

const AC = '#4470.ee2c7b2c';
const LOOKAHEAD = 64 * 1024;
const SLICE = 64;

afterAll(removeTemps);

const HELD = word(mulberry32(4470), 30_000);

function slicesOf(value: string): Set<string> {
  const out = new Set<string>();
  for (let at = 0; at + SLICE <= value.length; at++) out.add(value.slice(at, at + SLICE));
  return out;
}
const BASE64 = Buffer.from(HELD).toString('base64');
const SLICES = new Set([...slicesOf(HELD), ...slicesOf(BASE64)]);

function leakAt(text: string): number {
  for (let at = 0; at + SLICE <= text.length; at++) if (SLICES.has(text.slice(at, at + SLICE))) return at;
  return -1;
}

function filler(t: Transcript, n: number, pad: number): string {
  return `${claudeLine(t.id, t.cwd, { uuid: `f${n}`, role: 'user', text: `filler ${n}: ${'plain talk about the checkout page '.repeat(pad)}` }, 0, null)}\n`;
}

function placed(t: Transcript, start: number, after: number, value = HELD): { text: string; line: string; at: number } {
  let text = '';
  let n = 0;
  const probe = claudeLine(t.id, t.cwd, { uuid: 'held', role: 'user', text: `held:${value}` }, 0, null);
  const inLine = probe.indexOf(value);
  while (Buffer.byteLength(text) + 4096 + inLine < start) text += filler(t, n++, 40);
  const pad = start - Buffer.byteLength(text) - inLine;
  const line = claudeLine(t.id, t.cwd, { uuid: 'held', role: 'user', text: `held:${'x'.repeat(pad)}${value}` }, 0, null);
  const at = Buffer.byteLength(text) + line.indexOf(value);
  text += `${line}\n`;
  const end = Buffer.byteLength(text) + after;
  while (Buffer.byteLength(text) < end) text += filler(t, n++, 40);
  return { text, line, at };
}

async function storedLeaks(w: World, id: string): Promise<string[]> {
  const leaks: string[] = [];
  for (const [n, e] of (await archivedOf(w.record, id)).entries()) {
    for (const sha of new Set([...e.evidence, String(dataOf(e).evidence)])) {
      const at = leakAt(await copyText(w.store, sha));
      if (at >= 0) leaks.push(`transcript.archived #${n + 1}, evidence ${sha.slice(0, 12)}: a 64-byte slice of the held value at ${at}`);
    }
  }
  return leaks;
}

const STARTS: [string, number, string][] = [
  ['across PART', PART - HELD.length / 2, HELD],
  ['ending just past PART', PART - HELD.length + 100, HELD],
  ['across PART - 64 KiB', PART - LOOKAHEAD - HELD.length / 2, HELD],
  ['across PART + 64 KiB', PART + LOOKAHEAD - HELD.length / 2, HELD],
  ['ending just past PART + 64 KiB', PART + LOOKAHEAD - HELD.length + 100, HELD],
  ['across 2 PART', 2 * PART - HELD.length / 2, HELD],
  ['as base64, across PART', PART - BASE64.length / 2, BASE64],
];

it(`${AC} a held value of 30,000 bytes placed across the PART cut and the 64 KiB lookahead, raw in 6 positions and as base64 in 1, is redacted whole: no stored part holds a 64-byte slice of it or of its base64 and each copy reads back as the transcript redacted`, async () => {
  const w = await openWorld();
  try {
    const cases = STARTS.map(([name, start, value]) => {
      const t = claudeTranscript(w.env, []);
      const { text, at } = placed(t, start, PART + LOOKAHEAD, value);
      writeFileSync(t.path, text);
      return { name, t, text, at };
    });
    const archive = await openArchiveOn(w, { held: [HELD] });
    await archive.pass();
    const failures: string[] = [];
    for (const { name, t, text, at } of cases) {
      const copies = await archivedOf(w.record, t.id);
      if (!copies.length) { failures.push(`${name} (value at ${at}): no transcript.archived event`); continue; }
      for (const leak of await storedLeaks(w, t.id)) failures.push(`${name} (value at ${at}): ${leak}`);
      const joined = await copyText(w.store, String(dataOf(copies.at(-1)!).evidence));
      if (joined !== redacted(text, [HELD])) failures.push(`${name} (value at ${at}): the joined copy (${joined.length} chars) is not the transcript redacted (${redacted(text, [HELD]).length} chars)`);
    }
    expect(failures, 'positions whose held value was not redacted whole').toEqual([]);
  } finally { await w.close(); }
}, 300_000);

it(`${AC} a held value of 30,000 bytes across the PART cut and still being written at the transcript's end, read by repeated passes before the rest arrives, is never stored in part`, async () => {
  const w = await openWorld();
  try {
    const t = claudeTranscript(w.env, []);
    const { text, at } = placed(t, PART - HELD.length / 2, PART);
    const cut = at + HELD.length / 2 + 2000;
    writeFileSync(t.path, text.slice(0, cut));
    const archive = await openArchiveOn(w, { held: [HELD] });
    await archive.pass();
    await archive.pass();
    await archive.pass();
    appendFileSync(t.path, text.slice(cut));
    await archive.pass();
    expect(await storedLeaks(w, t.id), 'stored parts holding a 64-byte slice of the held value').toEqual([]);
    const copies = await archivedOf(w.record, t.id);
    expect(copies.length, 'the archive copied the transcript').toBeGreaterThan(0);
    expect(await copyText(w.store, String(dataOf(copies.at(-1)!).evidence)), 'the newest copy reads back as the whole transcript, redacted').toBe(redacted(text, [HELD]));
  } finally { await w.close(); }
}, 300_000);
