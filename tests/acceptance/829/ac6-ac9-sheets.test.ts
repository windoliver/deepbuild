import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GUTTER_X, area, book, bounds, type Spread } from './cards.ts';
import { closedFormCorners, distance, distanceToSpan, ownFrame, placed, reachOf, type Card, type P2 } from './folds.ts';
import {
  DIELINE_DEFAULTS, DPI, SHEET_MM, artDpi, artPixels, cornersOf, dieline, docId, fmt, frameOf, mentions, none, numbersNamed, png, popupDocument, posesAt, presented, receiptOf, refusedExport,
  run, scenario, sheetFiles, show, shown, useShow, type Drawn, type JsonObject, type Receipt,
} from './helpers.ts';
import {
  NEAR, apart, exampleSheet, laidOnItsSpread, marksLookAlike, overlap, piecesOf, refold, readSheet, within, type Laid, type Piece, type Refolded, type Sheet,
} from './sheets.ts';

const AC6 = 'AC6 #829.982d5a96';
const AC7 = 'AC7 #829.aad43c12';
const AC8 = 'AC8 #829.6bef862c';
const AC9 = 'AC9 #829.777e653f';
const bins = useShow();
const DOC = docId(1);
const { margin: MARGIN, bleed: BLEED } = DIELINE_DEFAULTS;
const SHEET = SHEET_MM[DIELINE_DEFAULTS.sheet]!;
const REFOLD_MM = 0.5;
const point = (p: P2): string => `(${p.map(fmt).join(', ')})`;

interface Exported { drawn: Drawn; receipt: Receipt; sheets: Sheet[]; orderPage: Sheet; pieces: Piece[]; problems: string[]; poses: JsonObject[] }
function exportedBook(angles: readonly number[] = []): Exported {
  const evidence = bins.folder();
  const drawn = popupDocument('A three-spread pop-up book', book(), evidence);
  const out = join(bins.folder(), 'book');
  const everything = [...drawn.spreads.map((s) => s.id), ...drawn.cards.map((c) => c.id)];
  const [shownReply, exported, ...poses] = run(bins.debug(), scenario(evidence, [DOC], [
    show(DOC, drawn.document), dieline(DOC, out, { format: 'svg' }), ...angles.map((angle) => posesAt(DOC, everything, angle)),
  ]), 'the three-spread book');
  presented(shownReply!, 'the three-spread book');
  const receipt = receiptOf(exported!, 'the book\'s dieline export');
  const { sheets, orderPage } = sheetFiles(out, 'the book\'s dieline export');
  const read = sheets.map((sheet, k) => piecesOf(sheet, k + 1));
  return { drawn, receipt, sheets, orderPage, poses, pieces: read.flatMap((r) => r.pieces), problems: read.flatMap((r) => r.problems) };
}

interface Fit { quarterTurns: number; off: number; move: (p: P2) => P2 }
function fits(card: Card, piece: Piece): Fit[] {
  return [0, 1, 2, 3].map((quarterTurns) => {
    const [cos, sin] = [[1, 0], [0, 1], [-1, 0], [0, -1]][quarterTurns] as [number, number];
    const turned = (p: P2): P2 => [p[0] * cos - p[1] * sin, p[0] * sin + p[1] * cos];
    const [fromX, fromY] = bounds(card.outline.map(turned));
    const [toX, toY] = bounds(piece.outline);
    const move = (p: P2): P2 => { const [x, y] = turned(p); return [x - fromX + toX, y - fromY + toY]; };
    return { quarterTurns, move, off: apart(card.outline.map(move), piece.outline) };
  });
}
const sameLine = (one: [P2, P2], other: [P2, P2], slack: number): boolean =>
  [[0, 1], [1, 0]].some(([a, b]) => Math.hypot(one[0][0] - other[a!]![0], one[0][1] - other[a!]![1]) <= slack && Math.hypot(one[1][0] - other[b!]![0], one[1][1] - other[b!]![1]) <= slack);

function againstItsCard(card: Card, piece: Piece, rotation: number): string[] {
  const all = fits(card, piece);
  const best = all.reduce((a, b) => (b.off < a.off ? b : a));
  const [x0, y0, x1, y1] = bounds(piece.outline);
  const [cx0, cy0, cx1, cy1] = bounds(card.outline);
  const where = `sheet ${piece.sheet}, piece ${card.id}`;
  if (best.off > NEAR) return [`${where}: its cut outline is ${fmt(best.off)} mm from the card's outline at 1:1 (it spans ${fmt(x1 - x0)} × ${fmt(y1 - y0)} mm, the card ${fmt(cx1 - cx0)} × ${fmt(cy1 - cy0)} mm)`];
  const failures: string[] = [];
  if (![rotation / 90, (4 - rotation / 90) % 4].some((q) => all[q]!.off <= NEAR)) failures.push(`${where}: the receipt turns it ${rotation}°, and its outline lies turned ${best.quarterTurns * 90}°`);
  card.folds.forEach((fold, k) => {
    const line: [P2, P2] = [best.move(fold.line[0]), best.move(fold.line[1])];
    const found = piece.folds.find((f) => sameLine(f.line, line, NEAR));
    if (!found) failures.push(`card ${card.id}: its ${fold.kind} fold ${k} from ${point(fold.line[0])} to ${point(fold.line[1])} is on no sheet`);
    else if (found.kind !== fold.kind) failures.push(`card ${card.id}: its fold ${k} from ${point(fold.line[0])} to ${point(fold.line[1])} is marked ${found.kind} on the sheet, and is a ${fold.kind} fold`);
  });
  if (piece.folds.length !== card.folds.length) failures.push(`${where}: the sheet marks ${piece.folds.length} folds, the card has ${card.folds.length}`);
  for (const tab of card.tabs) {
    const found = piece.glue.find((g) => apart(g.area, tab.path.map(best.move)) <= NEAR);
    if (!found) failures.push(`card ${card.id}: its glue tab for ${tab.to} is marked on no sheet with a label`);
    else if (found.to !== tab.to || !sameLine(found.line, tab.line, 0.01)) failures.push(`card ${card.id}: its glue tab for ${tab.to} along ${point(tab.line[0])} to ${point(tab.line[1])} is labelled for ${found.to} along ${point(found.line[0])} to ${point(found.line[1])}`);
  }
  if (piece.glue.length !== card.tabs.length) failures.push(`${where}: the sheet marks ${piece.glue.length} labelled glue areas, the card has ${card.tabs.length} tabs`);
  return failures;
}

function rebuilt(pieces: Piece[]): { refolded: Refolded[]; problems: string[] } {
  const laid: Laid[] = [];
  const problems: string[] = [];
  for (const piece of pieces) {
    const one = laidOnItsSpread(piece);
    problems.push(...one.problems);
    if (one.laid) laid.push(one.laid);
  }
  const folded = refold(laid);
  return { refolded: folded.refolded, problems: [...problems, ...folded.problems] };
}

function readHere(cards: Card[], spoiled: Parameters<typeof exampleSheet>[3]): { refolded: Refolded[]; problems: string[] } {
  const art = png(8, 8, [200, 200, 200]);
  const sheet = readSheet(exampleSheet([1200, 400], cards.map((card, k) => ({ card, at: [20 + 230 * k, 20] as P2, quarterTurns: 0 as const, art })), BLEED, spoiled), () => art);
  const read = piecesOf(sheet, 1);
  const folded = rebuilt(read.pieces);
  return { refolded: folded.refolded, problems: [...marksLookAlike([sheet]), ...read.problems, ...folded.problems] };
}

function outOfOrder(order: string[], cards: Card[]): string[] {
  const ids = cards.map((c) => c.id);
  const failures = ids.filter((id) => order.filter((o) => o === id).length !== 1).map((id) => `the order lists ${id} ${order.filter((o) => o === id).length} times, not once`);
  for (const card of cards) for (const tab of card.tabs) {
    if (ids.includes(tab.to) && order.includes(card.id) && order.includes(tab.to) && order.indexOf(card.id) < order.indexOf(tab.to)) failures.push(`the order lists ${card.id} before ${tab.to}, which it is glued to`);
  }
  return failures;
}

describe(`${AC6} every card once, at full size, on sheets an independent reader reads`, () => {
  it(`${AC6} a three-spread book exports to sheets where each card appears once, each cut outline within 0.1 mm of its card's at 1:1, cut, valley, mountain and glue marks told apart, no two pieces overlapping and every piece inside the margins`, () => {
    const cards = book().flatMap((s) => s.cards);
    const printable = (SHEET[0] - 2 * MARGIN) * (SHEET[1] - 2 * MARGIN);
    const paper = cards.reduce((sum, card) => sum + area(card.outline), 0);
    expect(paper, `the fixture: the five cards cover ${fmt(paper)} mm², more than the ${fmt(printable)} mm² inside one sheet's margins, so at 1:1 they need two sheets`).toBeGreaterThan(printable);

    const { receipt, sheets, pieces, problems } = exportedBook();
    expect(sheets.length, 'one SVG per sheet of the receipt, then the order page').toBe(receipt.sheets.length);
    none(sheets.flatMap((sheet, k) => (Math.abs(sheet.size[0] - SHEET[0]) <= 0.01 && Math.abs(sheet.size[1] - SHEET[1]) <= 0.01 ? [] : [`sheet ${k + 1} is ${fmt(sheet.size[0])} × ${fmt(sheet.size[1])} mm, and an a4 sheet is ${SHEET[0]} × ${SHEET[1]} mm`])), 'each sheet is the default a4 at its physical size');
    none([...problems, ...marksLookAlike(sheets)], 'the reader tells the sheets\' pieces and their cut, valley, mountain and glue marks apart');
    const listed = receipt.sheets.flatMap((sheet) => sheet.pieces.map((piece) => piece.card));
    expect([...listed].sort(), 'the receipt lists each card once').toEqual(cards.map((c) => c.id).sort());
    expect(pieces.map((p) => p.name).sort(), 'the sheets hold each card once').toEqual(cards.map((c) => c.id).sort());

    const failures: string[] = [];
    receipt.sheets.forEach((sheet, k) => {
      for (const entry of sheet.pieces) {
        const piece = pieces.find((p) => p.sheet === k + 1 && p.name === entry.card);
        if (!piece) { failures.push(`sheet ${k + 1}: the receipt lists ${entry.card} there, and the sheet holds no piece of that name`); continue; }
        failures.push(...againstItsCard(cards.find((c) => c.id === entry.card)!, piece, entry.rotation));
        const [x0, y0, x1, y1] = bounds(piece.outline);
        if (entry.at[0] < x0 - BLEED - NEAR || entry.at[0] > x1 + BLEED + NEAR || entry.at[1] < y0 - BLEED - NEAR || entry.at[1] > y1 + BLEED + NEAR) failures.push(`sheet ${k + 1}, piece ${entry.card}: the receipt puts it at ${point(entry.at)} mm, and its outline with its bleed spans ${point([x0 - BLEED, y0 - BLEED])} to ${point([x1 + BLEED, y1 + BLEED])}`);
        const past = piece.outline.filter(([x, y]) => x < MARGIN - 0.01 || y < MARGIN - 0.01 || x > SHEET[0] - MARGIN + 0.01 || y > SHEET[1] - MARGIN + 0.01);
        if (past.length) failures.push(`sheet ${k + 1}, piece ${entry.card}: its outline crosses the ${MARGIN} mm margin at ${point(past[0]!)}`);
      }
    });
    for (const [k, one] of pieces.entries()) for (const other of pieces.slice(k + 1)) {
      if (one.sheet === other.sheet && overlap(one.outline, other.outline)) failures.push(`sheet ${one.sheet}: pieces ${one.name} and ${other.name} overlap`);
    }
    none(failures, 'the sheets against the book\'s cards');
    expect(receipt.sheets.length, 'the book needs at least two sheets at 1:1').toBeGreaterThanOrEqual(2);
  });
});

describe(`${AC7} the sheets alone refold to the document's poses`, () => {
  it(`${AC7} the reader rebuilds each piece, glues the pieces by label and refolds the book from the sheets alone, within 0.5 mm of the document's evaluated poses at 0°, 45°, 90°, 135° and 180°`, () => {
    const cards = book().flatMap((s) => s.cards);
    const here = readHere(cards, {});
    expect(here.problems, 'the reader refolds a sheet drawn here as the README shapes it').toEqual([]);
    for (const angle of [0, 45, 90, 135, 180]) for (const folded of here.refolded) {
      const want = closedFormCorners(cards.find((c) => c.id === folded.name)!, GUTTER_X, angle);
      const got = folded.laid.outline.map((p) => placed(ownFrame(angle), reachOf(folded.mechanism, folded.gutterX, p, angle)));
      expect(Math.max(...want.map((w) => Math.min(...got.map((g) => distance(w, g))))), `the reader's refold of ${folded.name} at ${angle}° is the closed form`).toBeLessThanOrEqual(0.001);
    }
    expect(readHere(cards, { swappedFold: 'tent/1' }).problems.join('\n'), 'the reader names a fold whose valley and mountain marks are swapped').toMatch(/^card tent: the fold from \(170\.0, 60\.0\) to \(170\.0, 140\.0\) is marked valley/);
    expect(readHere(cards, { droppedGlueLabel: 'vee' }).problems.join('\n'), 'the reader names a card whose glue label is dropped').toMatch(/piece vee: a glue area carries 0 glue labels/);

    const angles = [0, 45, 90, 135, 180];
    const { drawn, pieces, problems, poses } = exportedBook(angles);
    const { refolded, problems: unfolded } = rebuilt(pieces);
    none([...problems, ...unfolded], 'the reader rebuilds, glues and refolds the book from its sheets alone');
    expect(refolded.map((r) => r.name).sort(), 'every card of the book is refolded').toEqual(drawn.cards.map((c) => c.id).sort());
    const failures: string[] = [];
    for (const folded of refolded) {
      const s: Spread | undefined = drawn.spreads.find((one) => one.pages[0] === folded.pages[0] && one.pages[1] === folded.pages[1]);
      if (!s) { failures.push(`card ${folded.name}: its labels glue it between the pages ${folded.pages.join(' and ')}, left then right, and no spread of the document has them so`); continue; }
      angles.forEach((angle, k) => {
        const frame = frameOf(poses[k]!, s, angle, `the book at ${angle}°`);
        const evaluated = cornersOf(poses[k]!, folded.name, `the book at ${angle}°`);
        const refoldedTo = [...folded.laid.outline, ...folded.laid.folds.flatMap((f) => f.line)].map((p) => placed(frame, reachOf(folded.mechanism, folded.gutterX, p, angle)));
        evaluated.forEach((corner, c) => {
          const off = Math.min(...refoldedTo.map((p) => distance(p, corner)));
          if (off > REFOLD_MM) failures.push(`card ${folded.name}: at ${angle}° the document's corner ${c} is ${fmt(off)} mm from the nearest corner its sheet refolds to`);
        });
        refoldedTo.forEach((p) => {
          const off = Math.min(...evaluated.map((corner, c) => distanceToSpan(p, corner, evaluated[(c + 1) % evaluated.length]!)));
          if (off > REFOLD_MM) failures.push(`card ${folded.name}: at ${angle}° a corner its sheet refolds to is ${fmt(off)} mm from the document's evaluated outline`);
        });
      });
    }
    none(failures, 'the refolded book beside the document\'s evaluated poses');
  });
});

describe(`${AC8} art at 300 dpi with bleed past the cut line`, () => {
  it(`${AC8} each piece's art is printed at 300 dpi or more at its physical size and reaches past the cut line by the bleed, and a card whose art falls below that fails the export, naming the card and its dpi`, () => {
    const { drawn, receipt, pieces, problems } = exportedBook();
    none(problems, 'the reader reads the sheets');
    expect(receipt.art.map((a) => a.card).sort(), 'the receipt lists each card\'s art once').toEqual(drawn.cards.map((c) => c.id).sort());
    const failures: string[] = [];
    for (const card of drawn.cards) {
      const given = artDpi(card, artPixels(card, DPI));
      const printed = receipt.art.find((a) => a.card === card.id)!.dpi;
      if (printed < DPI || printed > given + 1) failures.push(`card ${card.id}: the receipt prints its art at ${fmt(printed)} dpi, and the art given is ${fmt(given)} dpi at the card's size`);
      const piece = pieces.find((p) => p.name === card.id);
      if (!piece) { failures.push(`card ${card.id}: no sheet holds its piece`); continue; }
      if (piece.art.length !== 1) { failures.push(`card ${card.id}: ${piece.art.length} images cover its piece, not its one art`); continue; }
      const image = piece.art[0]!;
      const sides = [Math.hypot(image.corners[1]![0] - image.corners[0]![0], image.corners[1]![1] - image.corners[0]![1]), Math.hypot(image.corners[3]![0] - image.corners[0]![0], image.corners[3]![1] - image.corners[0]![1])];
      const density = Math.min((image.pixels[0] * 25.4) / sides[0]!, (image.pixels[1] * 25.4) / sides[1]!);
      if (Math.round(density) < DPI) failures.push(`card ${card.id}: its art is ${image.pixels.join(' × ')} px over ${fmt(sides[0]!)} × ${fmt(sides[1]!)} mm on the sheet, ${fmt(density)} dpi, under ${DPI}`);
      const turn = Math.sign(piece.outline.reduce((sum, [x, y], k) => { const [nx, ny] = piece.outline[(k + 1) % piece.outline.length]!; return sum + x * ny - nx * y; }, 0));
      const bare = piece.outline.flatMap((a, k) => {
        const b = piece.outline[(k + 1) % piece.outline.length]!;
        const span = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const steps = Math.max(1, Math.ceil(span / 2));
        return Array.from({ length: steps }, (_, step): P2 => [a[0] + ((b[0] - a[0]) * step) / steps + (turn * (b[1] - a[1]) * (BLEED - NEAR)) / span, a[1] + ((b[1] - a[1]) * step) / steps - (turn * (b[0] - a[0]) * (BLEED - NEAR)) / span]);
      }).filter((p) => !within(p, image.corners, 0.01) || (image.clip !== null && !within(p, image.clip, 0.01)));
      if (bare.length) failures.push(`card ${card.id}: ${fmt(BLEED - NEAR)} mm past its cut line at ${point(bare[0]!)} on sheet ${piece.sheet} there is no art, and the bleed is ${BLEED} mm`);
    }
    none(failures, 'each piece\'s art on its sheet');

    const evidence = bins.folder();
    const low = popupDocument('The book with one card\'s art at half the dpi', book(), evidence, (card) => (card.id === 'wall' ? DPI / 2 : DPI));
    const wall = low.cards.find((c) => c.id === 'wall')!;
    const given = artDpi(wall, artPixels(wall, DPI / 2));
    const [shownLow, refused] = run(bins.debug(), scenario(evidence, [DOC], [show(DOC, low.document), dieline(DOC, join(bins.folder(), 'low'), { format: 'svg' })]), 'the book with low art');
    presented(shownLow!, 'the book with one card\'s art at half the dpi');
    const reply = refusedExport(refused!, 'the export of the book whose card wall has art under 300 dpi');
    expect(mentions(reply, 'wall'), `the refusal names the card wall: ${shown(reply)}`).toBe(true);
    expect(low.cards.filter((c) => c.id !== 'wall' && mentions(reply, c.id)).map((c) => c.id), 'the refusal names no card whose art is fine').toEqual([]);
    expect(numbersNamed(reply, 'dpi').some((dpi) => Math.abs(dpi - given) <= 1), `the refusal names the card's dpi, ${fmt(given)}: ${shown(reply)}`).toBe(true);
  });
});

describe(`${AC9} the order page glues every card after what it stands on`, () => {
  it(`${AC9} the order page and the receipt list every card once, each after anything it is glued to`, () => {
    const cards = book().flatMap((s) => s.cards);
    expect(outOfOrder(['step', 'tent', 'vee', 'arch', 'wall'], cards), 'the judge names a card listed before its base, and the base').toEqual(['the order lists step before tent, which it is glued to']);
    expect(cards.findIndex((c) => c.id === 'step'), 'the fixture: the document holds step before tent, the card it is glued to').toBeLessThan(cards.findIndex((c) => c.id === 'tent'));

    const { receipt, orderPage } = exportedBook();
    none(outOfOrder(receipt.order, cards), 'the receipt\'s order');
    const ids = cards.map((c) => c.id);
    const lines = orderPage.labels.map((label) => label.text.split(' ')[0]!).filter((first) => ids.includes(first));
    none(outOfOrder(lines, cards), 'the order page, read from its labels');
    expect(lines, 'the order page lists the cards in the receipt\'s order').toEqual(receipt.order);
  });
});
