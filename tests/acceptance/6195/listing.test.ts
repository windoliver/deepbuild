import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LISTED, REPO, brief, isObject, none, type JsonValue } from './helpers.ts';

const LISTING = 'docs/evidence/6195/fw-fh-frames.json';
const OWN = ['tests/acceptance/6195/', 'docs/evidence/6195/'];
const LITERAL = /["'][-+]?(?:\d+(?:\.\d+)?|\.\d+)(?:\s*\/\s*\d+(?:\.\d+)?)?\s*f[wh]\s*["']/g;
const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const isGallery = (path: string): boolean => path.split('/').slice(0, -1).includes('gallery');
const isGolden = (path: string): boolean => path.split('/').slice(0, -1).some((d) => d === 'golden' || d === 'goldens') || /\.golden\./.test(basename(path));

function written(): Map<string, string[]> {
  const files = execFileSync('git', ['ls-files', '-z'], { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }).split('\0').filter((p) => p !== '');
  const found = new Map<string, string[]>();
  for (const path of files) {
    if (OWN.some((o) => path.startsWith(o)) || !(isGallery(path) || isGolden(path))) continue;
    const full = join(REPO, path);
    if (!existsSync(full) || statSync(full).size > 32 * 1024 * 1024) continue;
    const bytes = readFileSync(full);
    if (bytes.includes(0)) continue;
    const literals = [...bytes.toString('utf8').matchAll(LITERAL)].map((m) => m[0]);
    if (literals.length > 0) found.set(path, [...new Set(literals)]);
  }
  return found;
}

interface Row { path: string; before: string; after: string }
function listingRows(): Row[] {
  const file = join(REPO, LISTING);
  expect(existsSync(file), `${LISTING} lists every gallery piece and golden that writes fw or fh, with its frame before and after (README: criterion ${LISTED})`).toBe(true);
  let parsed: JsonValue;
  try { parsed = JSON.parse(readFileSync(file, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`${LISTING} is JSON: ${(e as Error).message}`); }
  expect(isObject(parsed) && Array.isArray(parsed['pieces']), `${LISTING} is {"pieces": [...]}: ${brief(parsed, 600)}`).toBe(true);
  return ((parsed as { pieces: JsonValue[] }).pieces).map((r, i) => {
    expect(isObject(r) && typeof r['path'] === 'string' && typeof r['before'] === 'string' && typeof r['after'] === 'string', `${LISTING} pieces[${i}] is {path, before, after}, each a string: ${brief(r, 600)}`).toBe(true);
    const o = r as { path: string; before: string; after: string };
    return { path: o.path, before: o.before, after: o.after };
  });
}

function frameFailure(row: Row, side: 'before' | 'after'): string | null {
  const file = join(REPO, dirname(LISTING), row[side]);
  if (!existsSync(file)) return `${row.path}: its frame ${side}, ${row[side]}, is not beside ${LISTING}`;
  return readFileSync(file).subarray(0, 8).equals(PNG) ? null : `${row.path}: its frame ${side}, ${row[side]}, is not a PNG`;
}

function listingFailures(found: Map<string, string[]>, rows: Row[]): string[] {
  const failures: string[] = [];
  const listed = new Set(rows.map((r) => r.path));
  for (const [path, literals] of [...found].sort(([a], [b]) => a.localeCompare(b))) {
    if (!listed.has(path)) failures.push(`${path} writes ${literals.slice(0, 4).join(', ')} and is not listed in ${LISTING}`);
  }
  for (const row of rows) {
    if (!found.has(row.path)) failures.push(`${LISTING} lists ${row.path}, which is no gallery piece or golden that writes fw or fh`);
    for (const side of ['before', 'after'] as const) {
      const f = frameFailure(row, side);
      if (f) failures.push(f);
    }
  }
  return failures;
}

describe(`${LISTED} every gallery piece and golden that writes fw or fh is listed with its frame before and after`, () => {
  it(`${LISTED} ${LISTING} lists exactly the gallery pieces and goldens in the checkout that write an fw or fh literal, each with a PNG frame before and after beside it`, () => {
    const rows = listingRows();
    const found = written();
    console.log(`${LISTED}: ${found.size} gallery piece(s) and golden(s) write fw or fh: ${[...found.keys()].join(', ') || 'none'}; ${LISTING} lists ${rows.length}`);
    none(listingFailures(found, rows), `${LISTING} against the gallery pieces and goldens that write fw or fh`);
  });

  it(`${LISTED} a planted gallery piece that writes "0.2fh" and is left out of ${LISTING} fails, naming the piece`, () => {
    const rows = listingRows();
    const planted = 'crates/deep-show/gallery/planted_6195_fh.json';
    const found = new Map([...written(), [planted, ['"0.2fh"']]]);
    const failures = listingFailures(found, rows);
    expect(failures.some((f) => f.startsWith(`${planted} writes "0.2fh"`)), `the listing judged against a planted piece names it: ${failures.join('\n')}`).toBe(true);
  });
});
