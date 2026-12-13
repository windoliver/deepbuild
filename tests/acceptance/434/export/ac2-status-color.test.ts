import { join } from 'node:path';
import { describe, it } from 'vitest';
import { none, useBuild, useFolders } from '../../1938/helpers.ts';
import { AC, CAMERA, TIMEOUT, exportReplies, markBox, material, nodesOfItem, readGlb, receiptOf, sceneOf, statusNamed, writtenFile, type Gltf } from './helpers.ts';

const show = useBuild();
const folder = useFolders();

const RED = [0.8, 0.1, 0.1, 1];
const TEAL = [0.05, 0.45, 0.4, 1];
const PARTS: Record<string, number[]> = { crate: RED, post: TEAL, wall: RED };

function paintedDoc() {
  return sceneOf('painted-434', {
    cam: CAMERA,
    red: material({ base_color: RED, roughness: 0.6 }),
    teal: material({ base_color: TEAL, metallic: 0.2, roughness: 0.4 }),
    crate: markBox([1, 1, 1], [-1.5, 0.5, 0], { material: 'red' }),
    post: markBox([0.3, 2, 0.3], [1.5, 1, 0], { material: 'teal' }),
    wall: { kind: 'arch.wall@1', params: { a: [-2, 3], b: [2, 3], thickness: 0.2, height: 2.4, justify: 'center', outside: 'left', cut_height: 1.2 }, material: 'red' },
    plain: { kind: 'mark.box@1', params: { size: [0.5, 0.5, 0.5], paint: { fill: { role: 'accent' } } }, at: { pos: [0, 0.25, 2] } },
  }, { requires: { modules: { scene3d: '^1', building: '^1' } } });
}

function colorsOfItem(g: Gltf, item: string): { node: string; color: number[] | undefined }[] {
  return nodesOfItem(g, item).flatMap((n) => {
    const node = g.json.nodes![n]!;
    if (node.mesh === undefined) return [];
    return g.json.meshes![node.mesh]!.primitives.map((p) => ({
      node: node.name ?? `node ${n}`,
      color: p.material === undefined ? undefined : g.json.materials?.[p.material]?.pbrMetallicRoughness?.baseColorFactor ?? [1, 1, 1, 1],
    }));
  });
}

describe(`${AC[2]} a status color never leaves in an export`, () => {
  it(`${AC[2]} each part exports with its own material's base color, a material-less mark with its paint's color, and no material in the file holds a status color`, () => {
    const evidence = folder();
    const out = join(evidence, 'painted.glb');
    const [reply] = exportReplies(show(), evidence, paintedDoc(), [{ out }]);
    const g = readGlb(writtenFile(out, receiptOf(reply!, 'the painted scene'), 'painted.glb'), 'painted.glb');
    const failures: string[] = [];
    for (const [item, want] of Object.entries(PARTS)) {
      const parts = colorsOfItem(g, item);
      if (parts.length === 0) failures.push(`${item} is written with no mesh node named by it`);
      for (const p of parts) {
        if (!p.color) failures.push(`${p.node} is written with no material, where ${item}'s material has base color [${want.join(', ')}]`);
        else if (p.color.some((c, k) => Math.abs(c - want[k]!) > 1e-6)) failures.push(`${p.node} is written with base color [${p.color.join(', ')}], not its material's [${want.join(', ')}]${statusNamed(p.color) ? `: the ${statusNamed(p.color)} status color` : ''}`);
      }
    }
    const plain = colorsOfItem(g, 'plain');
    if (plain.length === 0) failures.push('plain is written with no mesh node named by it');
    for (const p of plain) if (!p.color) failures.push(`${p.node} is written with no material, where its paint has a color`);
    (g.json.materials ?? []).forEach((m, i) => {
      for (const [field, color] of [['baseColorFactor', m.pbrMetallicRoughness?.baseColorFactor], ['emissiveFactor', m.emissiveFactor]] as const) {
        const named = color && color.some((c) => c > 0) ? statusNamed(color) : undefined;
        if (named) failures.push(`material ${i} (${m.name ?? 'unnamed'}) carries the ${named} status color as its ${field}: [${color!.join(', ')}]`);
      }
    });
    none(failures, `${AC[2]}: the painted scene's export`);
  }, TIMEOUT);
});
