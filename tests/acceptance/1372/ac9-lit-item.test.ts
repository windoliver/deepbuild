import { join } from 'node:path';
import { describe, it } from 'vitest';
import { cubeDoc } from './fixtures.ts';
import { AC, TIMEOUT, attempt, docId, exportPage, fmt, none, pdfAt, plantedFails, presented, receiptOf, run, scenario, show, shown, svgAt, useShow } from './helpers.ts';

const ID = AC[9];
const shows = useShow();
const DOC = docId(1);
const LIT = 'ball';
const DPI = 600;

function litFailures(plant?: string): string[] {
  const out: string[] = [];
  const evidence = shows.folder();
  const folder = shows.folder();
  const [pdf, svg] = [join(folder, 'view.pdf'), join(folder, 'view.svg')];
  const r = run(shows.bin(), scenario(evidence, [DOC], [show(DOC, cubeDoc()), exportPage(DOC, pdf, 'pdf'), exportPage(DOC, svg, 'svg')]), 'the view with a lit ball beside an unlit cube', plant);
  attempt(out, 'the view', () => presented(r[0]!, 'the view with a lit ball'));
  const check = (format: string, reply: number, read: () => { paths: { item: string | null }[]; images: { item: string | null; dpi: number }[] }): void => {
    attempt(out, `the ${format}`, () => {
      const listed = receiptOf(r[reply]!, `the ${format} export`).pages[0]?.images.filter((i) => i.item === LIT) ?? [];
      const page = read();
      const paths = page.paths.filter((p) => p.item === LIT).length;
      if (paths) out.push(`item ${LIT}: drawn as ${paths} path objects in the ${format}`);
      const images = page.images.filter((i) => i.item === LIT);
      if (!images.length) out.push(`item ${LIT}: no image object in the ${format}`);
      for (const i of images) if (Math.abs(i.dpi - DPI) > 1) out.push(`item ${LIT}: embedded at ${fmt(i.dpi, 1)} dpi in the ${format}, not ${DPI}`);
      if (listed.length !== 1 || Math.abs(listed[0]!.dpi - DPI) > 1) out.push(`item ${LIT}: the ${format} receipt lists it ${shown(listed)}, not once at ${DPI} dpi`);
    });
  };
  check('PDF', 1, () => pdfAt(pdf, 'the PDF')[0] ?? { paths: [], images: [] });
  check('SVG', 2, () => svgAt(svg, ['cube', LIT], 'the SVG'));
  return out;
}

describe(`${ID} a lit item in a vector view embeds as an image at dpi, listed in the receipt`, () => {
  it(`${ID} the lit ball beside the unlit cube embeds as an image at 600 dpi in the PDF and the SVG, listed once in each receipt at 600 dpi, and as no path`, () => {
    none(litFailures(), 'the lit ball embeds as an image at the page dpi');
  }, TIMEOUT);

  it(`${ID} a planted export that flattens the lit ball into vectors fails, naming it`, () => {
    plantedFails(litFailures('lit_as_vectors'), `item ${LIT}: drawn as`, 'lit_as_vectors');
  }, TIMEOUT);
});
