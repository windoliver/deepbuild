import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'vitest';
import { BREAKS, CHANGED_BREAKS, ELEMENT_KINDS, PHOTO_COLORS, atlasDoc, photoPixels, series, seriesRows, tableCsv } from './fixtures.ts';
import { AC, TIMEOUT, attempt, docId, exportPage, filesUnder, none, plantedFails, presented, putEvidence, receiptOf, run, scenario, show, shown, stripedPng, useShow, type JsonObject, type PageReceipt } from './helpers.ts';

const ID = AC[7];
const shows = useShow();
const [BASE, BROKEN, MOVED, FAILING] = [docId(1), docId(2), docId(3), docId(4)];
const FILES = ['page-1.pdf', 'page-2.pdf', 'page-3.pdf'];
const exportSeries = (doc: string, folder: string): JsonObject => exportPage(doc, folder, 'pdf', { series: series() });
type Keys = Map<number, Map<string, string>>;

function keysOf(pages: PageReceipt[]): Keys {
  return new Map(pages.map((p) => [p.page, new Map(p.elements.map((e) => [e.kind, e.key]))]));
}
const bytesOf = (folder: string): Map<string, Buffer> => new Map(filesUnder(folder).map((f) => [f, readFileSync(join(folder, f))]));

function elementFailures(pages: PageReceipt[], what: string): string[] {
  const out: string[] = [];
  if (pages.map((p) => `${p.page}:${p.file}`).join(' ') !== '1:page-1.pdf 2:page-2.pdf 3:page-3.pdf') out.push(`${what}: the receipt lists pages ${pages.map((p) => `${p.page}:${p.file}`).join(', ')}, not pages 1 to 3 in ${FILES.join(', ')}`);
  for (const p of pages) for (const kind of ELEMENT_KINDS) {
    const found = p.elements.filter((e) => e.kind === kind);
    if (found.length !== 1) out.push(`${what}: page ${p.page} lists ${found.length} ${kind} elements, not 1`);
    else if (found[0]!.key === '' || found[0]!.inputs === null) out.push(`${what}: page ${p.page}'s ${kind} element has no content key or no inputs: ${shown({ kind, key: found[0]!.key, inputs: found[0]!.inputs }, 400)}`);
  }
  return out;
}

function matrixFailures(plant?: string): string[] {
  const out: string[] = [];
  const evidence = shows.folder();
  const good = PHOTO_COLORS.map((c) => putEvidence(evidence, stripedPng(...photoPixels(300), c)));
  const low = putEvidence(evidence, stripedPng(...photoPixels(150), PHOTO_COLORS[2]!));
  const [base, moved, failing] = [seriesRows(good), seriesRows(good, 46), seriesRows([good[0]!, good[1]!, low])].map((r) => putEvidence(evidence, tableCsv(r)));
  const [a, b, c, d] = [shows.folder(), shows.folder(), shows.folder(), shows.folder()];
  const docs = [BASE, BROKEN, MOVED, FAILING];
  const r = run(shows.bin(), scenario(evidence, docs, [
    show(BASE, atlasDoc(base!, good[0]!, BREAKS)), show(BROKEN, atlasDoc(base!, good[0]!, CHANGED_BREAKS)), show(MOVED, atlasDoc(moved!, good[0]!, BREAKS)), show(FAILING, atlasDoc(failing!, good[0]!, BREAKS)),
    exportSeries(BASE, a), exportSeries(BROKEN, b), exportSeries(MOVED, c), exportSeries(FAILING, d),
  ]), 'the three-page series and its changed inputs', plant);
  docs.forEach((doc, k) => attempt(out, `the atlas ${k + 1}`, () => presented(r[k]!, `the atlas sheet ${doc}`)));
  const first = attempt(out, 'the series', () => receiptOf(r[4]!, 'the three-page series'));
  if (!first) return out;
  out.push(...elementFailures(first.pages, 'the series'));
  const keys = keysOf(first.pages);
  const bytes = bytesOf(a);
  if ([...bytes.keys()].join(' ') !== FILES.join(' ')) out.push(`the series wrote ${[...bytes.keys()].join(', ')}, not ${FILES.join(', ')}`);

  const again = run(shows.bin(), scenario(evidence, [BASE], [show(BASE, atlasDoc(base!, good[0]!, BREAKS)), exportSeries(BASE, a)]), 'the same series exported again', plant);
  attempt(out, 'the series exported again', () => {
    const second = keysOf(receiptOf(again[1]!, 'the series exported again').pages);
    const after = bytesOf(a);
    for (const f of new Set([...bytes.keys(), ...after.keys()])) if (!bytes.get(f)?.equals(after.get(f) ?? Buffer.alloc(0))) out.push(`${f}: a byte changes when the same series is exported again`);
    for (const [page, kinds] of keys) for (const [kind, key] of kinds) if (second.get(page)?.get(kind) !== key) out.push(`page ${page}: its ${kind} key changes when the same series is exported again`);
  });

  attempt(out, 'the series with a changed break', () => {
    const changed = keysOf(receiptOf(r[5]!, 'the series with a changed break').pages);
    for (const page of [1, 2, 3]) for (const kind of ['map', 'legend']) {
      const [was, now] = [keys.get(page)?.get(kind), changed.get(page)?.get(kind)];
      if (was === undefined || now === undefined || was === now) out.push(`page ${page}: its ${kind} key stays ${String(now)} when a break changes`);
    }
  });

  attempt(out, 'the series with page 2 moved', () => {
    const changed = keysOf(receiptOf(r[6]!, 'the series with page 2 moved').pages);
    const moved = bytesOf(c);
    for (const page of [1, 3]) if (!moved.get(`page-${page}.pdf`)?.equals(bytes.get(`page-${page}.pdf`) ?? Buffer.alloc(0))) out.push(`page ${page}: a byte changes when only page 2's extent changes`);
    for (const kind of ['map', 'scale', 'locator']) {
      const [was, now] = [keys.get(2)?.get(kind), changed.get(2)?.get(kind)];
      if (was === undefined || now === undefined || was === now) out.push(`page 2: its ${kind} key stays ${String(now)} when its extent changes`);
    }
  });

  const failed = r[7]!;
  if (failed['outcome'] === 'exported') out.push(`page 3: its picture is below 300 dpi and the series still exported: ${shown(failed, 600)}`);
  const left = bytesOf(d);
  const extra = [...left.keys()].filter((f) => !['page-1.pdf', 'page-2.pdf'].includes(f));
  if (extra.length) out.push(`page 3: the failed export wrote ${extra.join(', ')}`);
  for (const f of ['page-1.pdf', 'page-2.pdf']) if (!left.get(f)?.equals(bytes.get(f) ?? Buffer.alloc(0))) out.push(`${f}: the series that fails on page 3 does not leave it as written`);
  return out;
}

describe(`${ID} a series of pages whose receipts show what depends on what`, () => {
  it(`${ID} on a 3-page series re-export changes no byte, a changed break changes every map and legend key, a changed extent on page 2 changes its map, scale and locator keys while pages 1 and 3 stay byte identical, and a failure on page 3 leaves pages 1 and 2 and writes no page 3`, () => {
    none(matrixFailures(), 'the series follows its inputs');
  }, TIMEOUT);

  it(`${ID} a planted series whose map and legend keys leave the breaks out, and one that writes pages as it goes, each fail`, () => {
    plantedFails(matrixFailures('key_without_breaks'), 'when a break changes', 'key_without_breaks');
    plantedFails(matrixFailures('writes_failed_page'), 'page 3: the failed export wrote', 'writes_failed_page');
  }, TIMEOUT);
});
