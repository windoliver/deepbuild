import { afterEach, describe, expect, it } from 'vitest';
import { AC1, LINE_X, MINUTE, cleanup, coveredColumns, drawnAtScale, hubWithPanel, openApp, pictureOfDoc, showOnPanel, sizeAt, sizeOf } from '../1553/helpers.ts';
import { inkLineBoard } from './helpers.ts';

afterEach(cleanup, MINUTE);

describe(`${AC1} At display scale 2, a 400 × 300 pt panel's picture is 800 × 600 texels, and its one-point line covers exactly 2 device pixels. The merge base fails with 400 × 300`, () => {
  it(`${AC1} an app at scale 2 takes a picture of 800 × 600 texels for the 400 × 300 pt panel, its one-point ink line two texels wide`, async () => {
    const s = await hubWithPanel();
    const app = await openApp(s);
    await drawnAtScale(app, 2);
    const rev = await showOnPanel(s, inkLineBoard());
    const entries = await drawnAtScale(app, 2);
    app.close();
    const { image } = await pictureOfDoc(s, entries, rev);
    expect(sizeOf(image), 'the picture an app at scale 2 takes for a 400 × 300 pt panel, in texels').toBe(sizeAt(2).join(' × '));
    const row = Math.floor(image.height / 2);
    expect(coveredColumns(image, row), `the one-point line at x = ${LINE_X} pt covers exactly 2 device pixels of row ${row}`).toEqual([LINE_X * 2, LINE_X * 2 + 1]);
  }, 10 * MINUTE);
});
