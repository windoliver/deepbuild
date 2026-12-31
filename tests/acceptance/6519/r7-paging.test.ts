import { describe, expect, it } from 'vitest';
import {
  GAS, Script, TIMEOUT, bodyIds, brief, docId, inputRead, of, pushWorld, readsOf, runShow, scenario, sceneDocument, setControl, slider, useDeepShow, useScratch,
  type Entry, type JsonObject, type JsonValue, type Track,
} from './helpers.ts';

const bin = useDeepShow();
const scratch = useScratch();
const DOC = docId('crowd');
const BODIES = bodyIds(400);
const PATHS = 1_000;
const TOKENS = 2_000;
const BYTES_A_TOKEN = 4;
const MOST_PAGES = 200;

const crowdDocument = (): JsonObject => sceneDocument(
  'The pushed crowd', 'Four hundred pucks one force pushes, its strength set by a slider: a #6519 acceptance fixture.',
  { [GAS]: slider('Gas', 0) }, pushWorld(BODIES, { control: GAS, each: 'entry', value: GAS }),
);
const play = (s: Script): void => setControl(s, GAS, 4, 30);

interface Page { n: number; bytes: number; changed: JsonObject[]; cursor: JsonValue | undefined }

function page(evidence: string, track: Track, entry: Entry, more: JsonObject, n: number): Page {
  const s = new Script(DOC, crowdDocument());
  play(s);
  s.track();
  const at = s.read(track.hash, entry, more);
  const reply = runShow(bin(), scenario(evidence, DOC, s.calls), `page ${n} of the crowd's read`)[at]!;
  const read = inputRead(reply, `page ${n} of the crowd's read`);
  return { n, bytes: JSON.stringify(reply).length, changed: read.changed, cursor: reply['cursor'] };
}

function allPages(evidence: string, track: Track, entry: Entry, more: JsonObject): Page[] {
  const pages: Page[] = [];
  let cursor: JsonValue | undefined;
  do {
    const p = page(evidence, track, entry, { ...more, ...(cursor === undefined ? {} : { cursor }) }, pages.length + 1);
    pages.push(p);
    cursor = p.cursor;
  } while (cursor !== undefined && pages.length < MOST_PAGES);
  expect(cursor, `the read ends its pages within ${MOST_PAGES}`).toBeUndefined();
  return pages;
}

const key = (c: JsonObject): string => `${String(c['step'])} ${String(c['path'])}`;

describe('#6519 R7: a long changed list pages under 2,000 tokens', () => {
  it('#6519.dd83716d R7 a read whose changed list holds 1,000 paths pages so every page is under 2,000 tokens at 4 bytes a token, and the pages joined equal the whole list', () => {
    const evidence = scratch();
    const { track, entries } = readsOf(bin(), evidence, DOC, crowdDocument(), play, of(GAS), 'the pushed crowd');
    const entry = entries[0]!;
    const pages = allPages(evidence, track, entry, {});
    const over = pages.filter((p) => p.bytes / BYTES_A_TOKEN >= TOKENS).map((p) => `page ${p.n} is ${p.bytes} bytes, ${Math.ceil(p.bytes / BYTES_A_TOKEN)} tokens`);
    expect(over, 'every page of the read is under 2,000 tokens at four bytes a token').toEqual([]);
    const joined = pages.flatMap((p) => p.changed);
    expect(joined.length, `the changed list holds at least ${PATHS} paths`).toBeGreaterThanOrEqual(PATHS);
    expect(new Set(joined.map(key)).size, 'no path is on two pages').toBe(joined.length);
    const named = new Set(joined.flatMap((c) => String(c['path']).split('.')));
    expect(BODIES.filter((b) => !named.has(b)), `every pushed puck is among what changed: ${brief(joined.slice(0, 8))}`).toEqual([]);
    const small = allPages(evidence, track, entry, { cap: 100 });
    expect(small.flatMap((p) => p.changed).map(key), 'the pages joined at a cap of 100 are the same whole list').toEqual(joined.map(key));
  }, TIMEOUT);
});
