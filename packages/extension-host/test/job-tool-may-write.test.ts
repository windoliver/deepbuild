import { expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { toolOf } from '../src/job-kinds.js';

const IMPORT = fileURLToPath(new URL('../../jobs/import', import.meta.url));

const sprites = (may_write: unknown) => ({ tool: 'sprites@1.0.0', params: {}, run: { dir: 'sprites', entry: 'sprites.mjs' }, qualification: null, outputs: ['clips', 'palette'], may_write });

it('a tool names the outputs it may write apart from those it always writes', () => {
  expect(toolOf('import', sprites(['markers']), IMPORT).may_write).toEqual(['markers']);
  for (const wrong of [[], ['palette'], [''], 'markers']) expect(() => toolOf('import', sprites(wrong), IMPORT), JSON.stringify(wrong)).toThrow("sprites@1.0.0's may_write names the outputs of import it writes only when its input holds them, at least one, none of them in its outputs");
});
