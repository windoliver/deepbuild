import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { run, useRender, type JsonObject } from '../496/helpers.ts';
import { CHINESE_TEXT, blocked, doc, inventory, line, lookFace } from './helpers.ts';

const b = useRender();
const made: string[] = [];
afterAll(() => { for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true }); });

function packBeside(change: (fonts: string) => void): { bin: string; dir: string } {
  const dir = mkdtempSync(join(tmpdir(), 'deep-4394-pack-'));
  made.push(dir);
  mkdirSync(join(dir, 'fonts'));
  const bin = join(dir, basename(b.bin()));
  copyFileSync(b.bin(), bin);
  chmodSync(bin, 0o755);
  for (const f of inventory()) copyFileSync(f.path, join(dir, 'fonts', f.file));
  change(join(dir, 'fonts'));
  return { bin, dir };
}

const card = (dir: string, n: number): JsonObject => line(join(dir, `card-${n}.png`), doc('refusal-card', [{ id: 'card', text: CHINESE_TEXT, pos: [800, 60] }], [1600, 160]));

function refusals(change: (fonts: string) => void): { firsts: JsonObject[]; laters: JsonObject[] } {
  const { bin, dir } = packBeside(change);
  const runs = [0, 1, 2].map((n) => run(bin, 'raster', [card(dir, 2 * n), card(dir, 2 * n + 1)]));
  return { firsts: runs.map((r) => r[0]!), laters: runs.map((r) => r[1]!) };
}

function refusedEveryTime({ firsts, laters }: { firsts: JsonObject[]; laters: JsonObject[] }, file: string, what: string): void {
  const picked = firsts.map((a) => ({ ok: a['ok'], code: a['code'], file: a['file'] }));
  expect(picked, `${what}: each fresh process refuses the face by name at the first text that needs it: ${JSON.stringify(firsts).slice(0, 1200)}`).toEqual(firsts.map(() => ({ ok: false, code: 'font_refused', file })));
  expect(firsts.map((a) => JSON.stringify(a)), `${what}: the same answer in every process`).toEqual(firsts.map(() => JSON.stringify(firsts[0])));
  expect(laters.map((a) => a['ok']), `${what}: a later line in the same process draws nothing either: ${JSON.stringify(laters).slice(0, 1200)}`).toEqual(laters.map(() => false));
  expect(laters.map((a) => JSON.stringify(a)), `${what}: the later line's answer is the same in every process`).toEqual(laters.map(() => JSON.stringify(laters[0])));
}

it('#4394.61d32d56 with every bundled face beside the binary, the Chinese card reads its face from that folder and draws no glyph from a font outside the bundled faces', () => {
  const cjk = lookFace('cjk');
  const { bin, dir } = packBeside(() => undefined);
  const [answer] = run(bin, 'raster', [card(dir, 0)]);
  expect(answer?.['ok'], `the card draws from the intact folder: ${JSON.stringify(answer).slice(0, 800)}`).toBe(true);
  const loaded = answer!['fonts_loaded'];
  if (!Array.isArray(loaded)) blocked(`raster answers no fonts_loaded list: ${JSON.stringify(answer).slice(0, 600)}`);
  expect((loaded as JsonObject[]).map((l) => l['file']), 'the card reads its fallback face').toContain(cjk.file);
  const texts = answer!['texts'] as unknown as Record<string, { glyphs?: { font?: unknown }[] }> | undefined;
  const glyphs = texts?.['card']?.glyphs;
  if (!Array.isArray(glyphs) || glyphs.length === 0) blocked(`raster answers no glyphs for the card: ${JSON.stringify(answer).slice(0, 600)}`);
  const outside = glyphs.map((g) => g.font).filter((font) => typeof font !== 'string' || !inventory().some((f) => String(font).endsWith(`crates/deep-text/fonts/${f.file}`)));
  expect(outside, 'glyph fonts that are no bundled face').toEqual([]);
}, 7_200_000);

it('#4394.61d32d56 a tampered NotoSansSC face beside the binary is refused by name against its SHA-256, the same on every line and every run', () => {
  const cjk = lookFace('cjk');
  const answers = refusals((fonts) => {
    const path = join(fonts, cjk.file);
    const bytes = readFileSync(path);
    bytes[bytes.length >> 1] = bytes[bytes.length >> 1]! ^ 0xff;
    writeFileSync(path, bytes);
  });
  refusedEveryTime(answers, cjk.file, 'tampered');
}, 7_200_000);

it('#4394.61d32d56 a missing NotoSansSC face beside the binary is refused by name, the same on every line and every run, and no system font stands in for it', () => {
  const cjk = lookFace('cjk');
  const answers = refusals((fonts) => rmSync(join(fonts, cjk.file)));
  refusedEveryTime(answers, cjk.file, 'missing');
}, 7_200_000);
