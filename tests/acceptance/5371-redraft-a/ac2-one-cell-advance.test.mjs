import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { ESC, FONTS, MONO_FACES, colorsOfCell, drawnTerminal, inkBetween, inkRowsBelow, monoFaceInkRatios, readFont, removeScratch } from './helpers.mjs';

after(removeScratch);

const COUNT = 10;
const FEED = `hello\r\n${'B'.repeat(COUNT)}\r\n\r\n${ESC}[1m${'B'.repeat(COUNT)}${ESC}[0m\r\n\r\n\r\n\r\n`;

function printableAdvances(file) {
  const font = readFont(join(FONTS, file));
  const advances = {};
  for (let c = 0x21; c < 0x7f; c++) advances[String.fromCodePoint(c)] = font.advanceOf(font.glyphOf(c));
  return { unitsPerEm: font.unitsPerEm, advances };
}

describe("Bold glyphs keep the grid's one-cell advance (the face advances 600/1000 em like Regular)", () => {
  test('#5371.041b769a the bundled JetBrains Mono Bold advances every printable ASCII glyph 600/1000 em, as Regular does', () => {
    const regular = printableAdvances(MONO_FACES.Regular);
    assert.ok(existsSync(join(FONTS, MONO_FACES.Bold)), `crates/deep-text/fonts/${MONO_FACES.Bold} is bundled`);
    const bold = printableAdvances(MONO_FACES.Bold);
    const off = Object.entries(bold.advances).filter(([, a]) => a !== 600).map(([g, a]) => `"${g}" ${a}`);
    assert.equal(regular.unitsPerEm, 1000, 'JetBrains Mono Regular has 1000 units per em');
    assert.equal(bold.unitsPerEm, 1000, `${MONO_FACES.Bold} has 1000 units per em`);
    assert.deepEqual(off, [], `${MONO_FACES.Bold} advances these glyphs other than 600/1000 em`);
    assert.deepEqual(bold.advances, regular.advances, 'Bold advances each printable glyph as Regular does');
  });

  test("#5371.041b769a in dark, each bold B of a row of ten in the replica's Terminal tab is drawn in JetBrains Mono Bold and sits in its own cell, as a row of ten plain B above it does", { timeout: 120 * 60_000 }, async () => {
    const { grid, hello, image } = await drawnTerminal('dark', FEED);
    const [plainRow, boldRow] = inkRowsBelow(image, hello, colorsOfCell(grid, 0, 3));
    assert.equal(plainRow?.glyphs.length, COUNT, `row 1 draws ten separate plain B: ${JSON.stringify(plainRow?.glyphs ?? null)}`);
    assert.ok(boldRow, 'row 3 draws the bold B');
    const plain = plainRow.glyphs.map((g) => g.centroid);
    const pitch = (plain[COUNT - 1] - plain[0]) / (COUNT - 1);
    const boldInk = plain.map((c) => inkBetween(boldRow.column, c - pitch / 2, c + pitch / 2));
    const measured = boldInk.reduce((s, g) => s + g.ink, 0) / plainRow.glyphs.reduce((s, g) => s + g.ink, 0);
    const faces = monoFaceInkRatios('B');
    const nearest = faces.reduce((a, b) => (Math.abs(b.ratio - measured) < Math.abs(a.ratio - measured) ? b : a));
    assert.equal(nearest.name, 'Bold', `row 3's bold B are JetBrains Mono ${nearest.name}'s, not Bold's: their ink is ${measured.toFixed(3)} times the plain row's (outline areas over Regular's: ${faces.map((f) => `${f.name} ${f.ratio.toFixed(3)}`).join(', ')})`);
    const bold = boldInk.map((g) => g.centroid);
    const misplaced = bold
      .map((c, i) => ({ cell: `(${i}, 3)`, off: c - bold[0] - (plain[i] - plain[0]) }))
      .filter(({ off }) => !(Math.abs(off) <= 0.75))
      .map(({ cell, off }) => `cell ${cell} "B" sits ${off.toFixed(2)} px off its cell against the plain B above it`);
    assert.deepEqual(misplaced, [], `the bold B keep the plain row's ${pitch.toFixed(2)} px cell pitch`);
    assert.ok(Math.abs(bold[0] - plain[0]) <= 1.5, `cell (0, 3) "B" starts in the plain B's cell: centroids ${bold[0].toFixed(2)} and ${plain[0].toFixed(2)} px`);
  });
});
