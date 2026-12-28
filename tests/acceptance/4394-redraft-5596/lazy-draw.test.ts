import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { decodePng } from '../377/helpers.ts';
import { run, useRender, type JsonObject } from '../496/helpers.ts';
import { ARABIC_TEXT, CHINESE_TEXT, EVERY_SCRIPT, LOAD_MS, blocked, doc, line, lookFace, type Placed } from './helpers.ts';

const b = useRender();
const CARDS = [['cjk', CHINESE_TEXT], ['arabic', ARABIC_TEXT]] as const;
const SIZE: [number, number] = [1600, 320];
const CUT = 160;

function drew(answer: JsonObject | undefined, what: string): JsonObject {
  expect(answer?.['ok'], `${what} draws: ${JSON.stringify(answer).slice(0, 800)}`).toBe(true);
  return answer!;
}

it('#4394.eecbd220 a Chinese and an Arabic text, each the first text of a fresh process, read and verify their fallback face in under 5 ms', () => {
  for (const [role, text] of CARDS) {
    const f = lookFace(role);
    const [answer] = run(b.bin(), 'raster', [line(join(b.out(), `load-${role}.png`), doc(`load-${role}`, [{ id: 'card', text, pos: [800, 60] }], SIZE))]);
    const loaded = drew(answer, `the ${role} card`)['fonts_loaded'];
    if (!Array.isArray(loaded)) blocked(`raster answers no fonts_loaded list for the ${role} card: ${JSON.stringify(answer).slice(0, 600)}`);
    const row = (loaded as JsonObject[]).find((l) => l['file'] === f.file);
    expect(row, `the ${role} card reads ${f.file}; fonts_loaded ${JSON.stringify(loaded)}`).toBeDefined();
    console.log(`READING ${f.file} read and verified in ${String(row!['ms'])} ms`);
    expect(row!['ms'], `${f.file} loads in under ${LOAD_MS} ms`).toBeLessThan(LOAD_MS);
  }
}, 7_200_000);

it('#4394.eecbd220 a Chinese and an Arabic card draw byte-identical pixels whether their face loads lazily in a fresh process or every bundled face was read and registered before them', () => {
  const all: Placed = { id: 'all-scripts', text: EVERY_SCRIPT, pos: [800, 240] };
  for (const [role, text] of CARDS) {
    const card: Placed = { id: 'card', text, pos: [800, 60] };
    const id = `card-${role}`;
    const lazyPng = join(b.out(), `lazy-${role}.png`);
    const eagerPng = join(b.out(), `eager-${role}.png`);
    const [lazy] = run(b.bin(), 'raster', [line(lazyPng, doc(id, [card], SIZE))]);
    drew(lazy, `the ${role} card in a fresh process`);
    const [warm, eager] = run(b.bin(), 'raster', [line(join(b.out(), `warm-${role}.png`), doc(id, [all], SIZE)), line(eagerPng, doc(id, [all, card], SIZE))]);
    drew(warm, 'the text in every fallback script');
    drew(eager, `the ${role} card after every face was read`);
    const l = decodePng(readFileSync(lazyPng));
    const e = decodePng(readFileSync(eagerPng));
    expect([e.width, e.height], 'both pictures are the same size').toEqual([l.width, l.height]);
    const rows = Math.floor((l.height * CUT) / SIZE[1]);
    const span = rows * l.width * 4;
    const ground = l.rgba.subarray(0, 4);
    let inked = 0;
    let differing = 0;
    for (let i = 0; i < span; i += 4) {
      if (l.rgba[i] !== ground[0] || l.rgba[i + 1] !== ground[1] || l.rgba[i + 2] !== ground[2] || l.rgba[i + 3] !== ground[3]) inked++;
      if (l.rgba[i] !== e.rgba[i] || l.rgba[i + 1] !== e.rgba[i + 1] || l.rgba[i + 2] !== e.rgba[i + 2] || l.rgba[i + 3] !== e.rgba[i + 3]) differing++;
    }
    expect(inked, `the ${role} card draws ink in its band`).toBeGreaterThan(0);
    expect(differing, `pixels of the ${role} card's band that differ between the lazy and the eager draw`).toBe(0);
  }
}, 7_200_000);
