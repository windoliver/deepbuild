import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { graph, snapshot } from '../1687/ac3-redraft/graph.mjs';
import { changedSnapshot } from '../1687/ac3-redraft/reviewed-loaders.mjs';
import { coreClosure, envNamed, loadsIn } from './loads.mjs';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));

function envNamedLoadsInCore(tree) {
  const value = graph(tree);
  const core = coreClosure(value);
  const found = [];
  for (const file of [...core].sort()) {
    for (const load of loadsIn(file, tree.texts.get(file)).found) {
      if (!load.literal && envNamed(tree, file, load.argument)) found.push(`${file}:${load.line} ${load.expression}`);
    }
  }
  return found;
}

const PLANTS = {
  'packages/record/src/planted-direct.ts': "import { createRequire } from 'node:module';\nimport { join } from 'node:path';\nexport function parts(name: string): unknown {\n  const folder = process.env.DEEP_HUB_TEST_FACTS;\n  return createRequire(import.meta.url)(join(folder ?? '', `${name}.parts.mjs`));\n}\n",
  'packages/record/src/planted-import.ts': "export const load = (): Promise<unknown> => import(process.env.DEEP_PLANTED_MODULE ?? '');\n",
  'packages/record/src/planted-folder.ts': "export const plantedFolder = process.env.DEEP_PLANTED_FOLDER ?? '';\n",
  'packages/record/src/planted-across.ts': "import { join } from 'node:path';\nimport { plantedFolder } from './planted-folder.js';\nexport const across = (name: string): Promise<unknown> => import(join(plantedFolder, name));\n",
};

test('#5533.f7c5b159 no module load inside the core\'s closure takes a path an environment variable names', () => {
  const tree = snapshot(ROOT);
  let planted = tree;
  for (const [file, text] of Object.entries(PLANTS)) planted = changedSnapshot(planted, file, text);
  const caught = envNamedLoadsInCore(planted).filter((site) => site.startsWith('packages/record/src/planted-'));
  assert.deepEqual(caught.map((site) => site.split(':')[0]).sort(), ['packages/record/src/planted-across.ts', 'packages/record/src/planted-direct.ts', 'packages/record/src/planted-import.ts'],
    'the oracle sees an environment-named load planted in the core, directly, by import() and through an imported constant');
  assert.deepEqual(envNamedLoadsInCore(tree), [], 'a module load inside the core\'s type-inclusive closure takes a path an environment variable names');
});
