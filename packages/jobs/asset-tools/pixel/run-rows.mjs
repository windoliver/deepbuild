import { Refused, paletteOf, palettesOf, rgbOf, serve, standingOf } from './common.mjs';
import { encodeRgba } from './png.mjs';

const MOST_SIDE = 64;
const MOST_FRAMES = 64;
const MOST_LEGEND = 33;
const CLEAR = [0, 0, 0, 0];

function cellOf(cell) {
  if (!Array.isArray(cell) || cell.length !== 2 || !cell.every((v) => Number.isInteger(v) && v >= 1)) throw new Refused(`cell ${JSON.stringify(cell)} is no [width, height] in px`);
  if (cell[0] > MOST_SIDE || cell[1] > MOST_SIDE) throw new Refused(`rows.limit: the cell is ${cell[0]} × ${cell[1]} px, past the limit of ${MOST_SIDE} × ${MOST_SIDE}`);
  return cell;
}

function inksOf(legend, colors) {
  if (typeof legend !== 'object' || legend === null || Array.isArray(legend)) throw new Refused('legend is no map from one character to a palette index or none');
  const keys = Object.keys(legend);
  if (keys.length > MOST_LEGEND) throw new Refused(`rows.limit: the legend has ${keys.length} entries, past the limit of ${MOST_LEGEND}`);
  return new Map(keys.map((ch) => {
    if (!/^[\x20-\x7e]$/.test(ch)) throw new Refused(`the legend key ${JSON.stringify(ch)} is not one printable ASCII character`);
    const v = legend[ch];
    if (v === 'none') return [ch, CLEAR];
    if (!Number.isInteger(v) || v < 0 || v > 255) throw new Refused(`the legend gives ${JSON.stringify(ch)} ${JSON.stringify(v)}, neither a palette index nor none`);
    if (v >= colors.length) throw new Refused(`rows.index: the legend gives ${JSON.stringify(ch)} the index ${v}, and the palette holds ${colors.length} colors, indices 0 to ${colors.length - 1}`);
    return [ch, [...rgbOf(colors[v]), 255]];
  }));
}

function drawn(rows, f, [w, h], inks) {
  if (!Array.isArray(rows) || !rows.every((r) => typeof r === 'string')) throw new Refused(`frame ${f} is no list of rows`);
  if (rows.length > MOST_SIDE) throw new Refused(`rows.limit: frame ${f} has ${rows.length} rows, past the limit of ${MOST_SIDE}`);
  if (rows.length !== h) throw new Refused(`rows.height: frame ${f} has ${rows.length} rows, and the cell is ${h} px high`);
  const data = new Uint8Array(w * h * 4);
  rows.forEach((row, y) => {
    const chars = [...row];
    if (chars.length !== w) throw new Refused(`rows.width: frame ${f}'s row ${y + 1} is ${chars.length} characters wide, and the cell is ${w} px wide`);
    chars.forEach((ch, x) => {
      const ink = inks.get(ch);
      if (!ink) throw new Refused(`rows.unknown_char: frame ${f}'s row ${y + 1}, column ${x + 1} holds ${JSON.stringify(ch)}, which the legend lacks`);
      data.set(ink, (y * w + x) * 4);
    });
  });
  return data;
}

serve('sprite.rows', async (params, inputs) => {
  const cell = cellOf(params.cell);
  const { frames } = params;
  if (!Array.isArray(frames) || !frames.length) throw new Refused('frames is no list of frames, each a list of rows');
  if (frames.length > MOST_FRAMES) throw new Refused(`rows.limit: ${frames.length} frames, past the limit of ${MOST_FRAMES}`);
  const colors = paletteOf(params.palette, palettesOf(inputs), { draw: true });
  const inks = inksOf(params.legend, colors);
  const ground = params.ground ?? 'all';
  standingOf(ground, frames.length);
  const pictures = frames.map((rows, k) => drawn(rows, k + 1, cell, inks));
  return { ...Object.fromEntries(pictures.map((data, k) => [`frame.${k}`, encodeRgba(cell[0], cell[1], data)])), clip: Buffer.from(JSON.stringify({ ground })) };
});
