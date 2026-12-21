import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { exportReplies, houseDoc, readGlb, receiptOf } from '../../434/export/helpers.ts';
import { heldOrBlocked, convertIn, openWorld, output, stored, tempDir, MESH } from '../../1985/helpers.ts';
import { trianglesOf, type Triangle } from './surface.ts';

export const AC18 = 'AC18 #436.dba82f27';
type Format = 'obj' | 'ply';
type Files = Record<string, Buffer>;
interface House { source: Triangle[]; files: Files }

function filesIn(folder: string): Files {
  return Object.fromEntries(readdirSync(folder, { recursive: true, withFileTypes: true }).filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name)).map((path) => [path.slice(folder.length + 1), readFileSync(path)]));
}

export function exportHouse(bin: string, format: Format): House {
  const dir = tempDir();
  const folder = join(dir, format);
  mkdirSync(folder);
  const plain = join(dir, 'house.glb');
  const [reply] = exportReplies(bin, dir, houseDoc(), [{
    out: plain, gltf: { keep: { ids: 'extras' }, outputs: { [format]: { profile: format, format, file: join(folder, `house.${format}`) } } },
  }]);
  receiptOf(reply!, `the house with its ${format} output`);
  expect(existsSync(join(folder, `house.${format}`)), `the export wrote house.${format}`).toBe(true);
  return { source: trianglesOf(readGlb(readFileSync(plain), 'house.glb')), files: filesIn(folder) };
}

export async function convertedBack(files: Files, format: Format, side: string[]): Promise<Buffer> {
  const world = await openWorld(Object.entries(files).map(([name, bytes]) => ({ name, bytes })));
  heldOrBlocked(world, MESH.tool);
  const ran = await convertIn(world, MESH.tool, { from: format, to: 'glb', ...(side.length ? { side } : {}) }, `house.${format}`, side);
  expect(ran.value.status, `house.${format} converts back in on ${MESH.tool}: ${ran.text.slice(0, 1500)}`).toBe('done');
  const glb = stored(world, output(ran, 'mesh').sha256);
  expect(glb, `the convert of house.${format} stores its .glb`).not.toBeNull();
  return glb!;
}

export const linesNamed = (text: string, word: string): string[] =>
  text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.split(/\s+/, 1)[0] === word).map((l) => l.slice(word.length).trim());
