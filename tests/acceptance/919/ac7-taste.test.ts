import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, BURST, DOC, FULL, ID, INDEXED, REPO, TIMEOUT, burstDoc, inconclusive, indexedDoc, isObject, sha256, sheetCall, sheetFiles, show, showRun, useShow, useTemp,
} from './helpers.ts';

const shows = useShow([FULL]);
const temp = useTemp();
const TASTE = join(REPO, 'docs', 'evidence', '919', 'taste.json');

function exportedPage(name: string, doc: Record<string, unknown>, frames: number, sheet: Record<string, unknown>, evidence: string): Buffer {
  const out = join(temp(), `${name}.json`);
  const [reply] = showRun(shows.bin(FULL), evidence, [[DOC.a, doc as never]], [sheetCall(DOC.a, out, frames, sheet)], `the ${name} sheet`);
  expect(reply!['outcome'], `the ${name} sheet is exported: ${show(reply)}`).toBe('exported');
  return sheetFiles(out, 1, false, `the ${name} sheet`).pages[0]!;
}

describe(`${AC[7]} Shown to you: the burst sheet's grid and the indexed-look sheet, taken from the exported files, and one taste call on them`, () => {
  it(`${AC[7]} the check run writes the burst sheet and the indexed-look sheet as exported, and the recorded taste call on exactly those files says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
    const burst = exportedPage('burst', burstDoc(), BURST.frames, { item: 'burst', pivot: 'burst#emitter' }, temp());
    const evidence = temp();
    const indexed = exportedPage('fx', indexedDoc(evidence, { max: 255 }), INDEXED.frames, { item: 'fx', light: 'bake' }, evidence);
    const dir = join(tmpdir(), 'deep-919-shown');
    mkdirSync(dir, { recursive: true });
    const shots = { burst: sha256(burst), indexed: sha256(indexed) };
    writeFileSync(join(dir, `burst-${shots.burst}.png`), burst);
    writeFileSync(join(dir, `indexed-${shots.indexed}.png`), indexed);
    const listed = Object.entries(shots).map(([n, sha]) => `  ${join(dir, `${n}-${sha}.png`)}`).join('\n');
    console.log(`${AC[7]}: the exported sheets:\n${listed}`);
    const ask = `attach these to the PR (node scripts/evidence-media.mjs push 919 <file>…), show them in the session, and record the one call in docs/evidence/919/taste.json:\n${listed}`;
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded; ${ask}`);
    const call = JSON.parse(readFileSync(TASTE, 'utf8')) as unknown;
    const c = isObject(call as never) ? (call as Record<string, unknown>) : {};
    const on = Array.isArray(c['screenshots']) ? [...c['screenshots']].map(String).sort() : [];
    if (c['criterion'] !== ID[7] || JSON.stringify(on) !== JSON.stringify(Object.values(shots).sort())) inconclusive(`docs/evidence/919/taste.json isn't a call on these files (${Object.values(shots).join(', ')}); ${ask}`);
    expect(c['call'], `the recorded taste call: ${show(call as never, 800)}`).toBe('looks_right');
  }, TIMEOUT);
});
