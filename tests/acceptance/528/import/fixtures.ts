import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GlbWriter } from '../../435/import/fixtures.ts';
import type { JsonObject } from '../../423/helpers.ts';

export const MESH = 'morph_layouts';
const DEFAULT_WEIGHTS = [0.5, 1.75];

type Rows = number[][];
interface PrimitiveSpec { attributes: Record<string, Rows>; targets?: Record<string, Rows>[] }

const TRIANGLE = [0, 1, 2];
const UP: Rows = [[0, 0, 1], [0, 0, 1], [0, 0, 1]];

const untargeted: PrimitiveSpec = {
  attributes: { POSITION: [[-3, 0, 0], [-2, 0, 0], [-3, 1, 0]], NORMAL: UP },
};

const positionAndNormal: PrimitiveSpec = {
  attributes: { POSITION: [[-0.5, 0, 0], [0.5, 0, 0], [0, 1, 0]], NORMAL: UP },
  targets: [
    { POSITION: [[0, 0, 0.25], [0, 0, -0.125], [0.1, 0.2, 0.3]], NORMAL: [[0.5, 0, 0], [0, 0.5, 0], [0.25, 0.25, 0]] },
    { POSITION: [[0.2, 0, 0], [0, 0.3, 0], [0, 0, 0.4]], NORMAL: [[0, -0.25, 0], [-0.5, 0, 0], [0.125, 0, -0.25]] },
  ],
};

const POSITION_ONLY = { POSITION: [[0, 0.5, 0], [0, 0, 0.5], [-0.25, 0, 0]] };
const COLOR_ONLY = { COLOR_0: [[-1, 1, 0, 0], [0, -1, 1, 0], [1, 0, -1, 0]] };
const thirdAttributes = { POSITION: [[2, 0, 0], [3, 0, 0], [2, 1, 0]], COLOR_0: [[1, 0, 0, 1], [0, 1, 0, 1], [0, 0, 1, 1]] };

function layoutGlb(third: PrimitiveSpec): Buffer {
  const w = new GlbWriter({ asset: { version: '2.0', generator: 'acceptance 528 import' }, scenes: [{ nodes: [0] }], nodes: [{ name: MESH, mesh: 0 }] });
  const accessorOf = (semantic: string, rows: Rows): number =>
    (semantic === 'POSITION' ? w.positions(rows.flat()) : w.floats(rows.flat(), rows[0]!.length === 4 ? 'VEC4' : 'VEC3'));
  const accessorsOf = (attributes: Record<string, Rows>): JsonObject =>
    Object.fromEntries(Object.entries(attributes).map(([semantic, rows]) => [semantic, accessorOf(semantic, rows)]));
  const primitives = [untargeted, positionAndNormal, third].map((p) => ({
    attributes: accessorsOf(p.attributes),
    ...(p.targets ? { targets: p.targets.map(accessorsOf) } : {}),
    indices: w.indices(TRIANGLE),
  }));
  w.json['meshes'] = [{ name: MESH, primitives, weights: DEFAULT_WEIGHTS }];
  return w.build();
}

export const LAYOUTS: Record<string, () => Buffer> = {
  'gltf-example': () => layoutGlb({ attributes: thirdAttributes, targets: [POSITION_ONLY, COLOR_ONLY] }),
  'third-primitive-one-target': () => layoutGlb({ attributes: thirdAttributes, targets: [POSITION_ONLY] }),
  'normal-target-without-normals': () => layoutGlb({ attributes: thirdAttributes, targets: [{ ...POSITION_ONLY, NORMAL: UP }, COLOR_ONLY] }),
};

interface Refusal { code: string; path: string; names_mesh?: boolean }
interface Imports { targets: number; dropped: { primitive: string; input: string }[] }
export interface LayoutsScene { scene: string; format: number; about: string; mesh: string; imports: Record<string, Imports>; refused: Record<string, Refusal> }

const HERE = dirname(fileURLToPath(import.meta.url));
export const layoutsScene = (): LayoutsScene =>
  JSON.parse(readFileSync(join(HERE, 'fixtures', 'parity', 'io', 'gltf-morph-layouts.scene'), 'utf8')) as LayoutsScene;
