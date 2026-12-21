import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BREAKS, PHOTO_COLORS, atlasDoc, photoPixels, series, seriesRows, tableCsv } from './fixtures.ts';
import { AC, REPO, SUITE, TIMEOUT, docId, exportPage, filesUnder, inconclusive, isObject, obj, presented, putEvidence, receiptOf, run, scenario, sha256, show, shown, stripedPng, usePdfRaster, useShow, type JsonValue } from './helpers.ts';

const ID = AC[10];
const CRITERION = '#1372.bc7f3ac6';
const shows = useShow();
const raster = usePdfRaster();
const [SHEET, SERIES] = [docId(1), docId(2)];
const SHOTS = join(REPO, 'target', 'acceptance', '1372');
const TASTE = join(SUITE, 'TASTE.json');
const NAMES = ['a3-sheet.png', 'series-1.png', 'series-2.png', 'series-3.png'] as const;
const SHOWN_DPI = 100;

describe(`${ID} an A3 sheet read back from the PDF and a series of three pages, and the one taste call on them`, () => {
  it(`${ID} the run reads back the A3 sheet and the three series pages from the exported PDFs with the pinned reader, and the call recorded on exactly those pictures says they look right`, () => {
    const others = readdirSync(SUITE).filter((f) => f.endsWith('.ts') && f !== 'ac10-taste.test.ts');
    expect(others.filter((f) => readFileSync(join(SUITE, f), 'utf8').includes('TASTE.json')), 'no other file of this suite reads the taste call').toEqual([]);

    const evidence = shows.folder();
    const photos = PHOTO_COLORS.map((c) => putEvidence(evidence, stripedPng(...photoPixels(300), c)));
    const table = putEvidence(evidence, tableCsv(seriesRows(photos)));
    const [one, many] = [shows.folder(), shows.folder()];
    const sheetPdf = join(one, 'sheet.pdf');
    const r = run(shows.bin(), scenario(evidence, [SHEET, SERIES], [
      show(SHEET, atlasDoc(table, photos[0]!, BREAKS)), show(SERIES, atlasDoc(table, photos[0]!, BREAKS)), exportPage(SHEET, sheetPdf, 'pdf'), exportPage(SERIES, many, 'pdf', { series: series() }),
    ]), 'the A3 sheet and the series for the taste call');
    presented(r[0]!, 'the A3 sheet');
    presented(r[1]!, 'the series sheet');
    receiptOf(r[2]!, 'the A3 sheet\'s PDF export');
    const pages = receiptOf(r[3]!, 'the series export').pages;
    expect(filesUnder(many), 'the series wrote its three pages').toEqual(['page-1.pdf', 'page-2.pdf', 'page-3.pdf']);
    expect(pages.length, 'the series receipt lists three pages').toBe(3);

    mkdirSync(SHOTS, { recursive: true });
    const sources = [sheetPdf, join(many, 'page-1.pdf'), join(many, 'page-2.pdf'), join(many, 'page-3.pdf')];
    NAMES.forEach((name, k) => writeFileSync(join(SHOTS, name), raster.rasterize(sources[k]!, 1, SHOWN_DPI, join(one, name))));
    const hashes = Object.fromEntries(NAMES.map((n) => [n, sha256(readFileSync(join(SHOTS, n)))])) as Record<(typeof NAMES)[number], string>;
    const listed = NAMES.map((n) => `  ${join('target', 'acceptance', '1372', n)}  ${hashes[n]}`).join('\n');
    console.log(`${CRITERION}: pictures read back in this run by ${raster.reader()} at ${SHOWN_DPI} dpi from the exported PDFs:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them in the session\n${listed}\nand record the call in tests/acceptance/1372/TASTE.json (README: The taste call)`);
    let parsed: JsonValue;
    try { parsed = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    const call = obj(parsed, 'TASTE.json');
    expect(call['issue'], 'TASTE.json: issue').toBe(1372);
    expect(call['criterion'], 'TASTE.json: criterion').toBe(CRITERION);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    const who = call['who'];
    expect(typeof who === 'string' && who.trim() !== '', 'TASTE.json: who made the call').toBe(true);
    const when = call['when'];
    expect(typeof when === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(when) && !Number.isNaN(Date.parse(when)), `TASTE.json: when, an ISO 8601 time, got ${shown(when)}`).toBe(true);
    const maker = call['maker'];
    expect(isObject(maker) && Object.keys(maker).length === 1 && ('person' in maker || 'agent' in maker), `TASTE.json: maker, a person or an agent, got ${shown(maker)}`).toBe(true);
    const named = obj(call['screenshots'], 'TASTE.json: screenshots, by name');
    expect(Object.keys(named).sort(), 'TASTE.json names the A3 sheet and the three series pages').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => named[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call (${String(who)}, ${String(when)}) was made on other pictures than this run's: ${other.map((n) => `${n} recorded ${shown(named[n])}, taken ${hashes[n]}`).join('; ')}`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(who)}, ${String(when)}) says these don't look right${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
    console.log(`${CRITERION}: taste call recorded by ${String(who)} at ${String(when)} on these pictures: looks right`);
  }, TIMEOUT);
});
