// What deep-hook's MCP servers list (#824, #3504): the action tools, codes' pages and instructions (#2897) to
// crates/deep-hook/src/actions.json, the deep_* tools and instructions to deep.json, from the built hub. Run after
// `npm run build -w @deepbuild/hub`; packages/hub/test/actions-server.test.ts fails while either holds anything else.
import { writeFileSync } from 'node:fs';
import { CODES } from '../packages/hub/dist/codes.js';
import { example } from '../packages/hub/dist/examples.js';
import { checksLine, deepResources, guide, llmsPage, NO_SPEC, packsLine } from '../packages/hub/dist/llms.js';
import { actionToolList, instructionsFor, toolList } from '../packages/hub/dist/tools.js';

const write = (file, value) => writeFileSync(new URL(`../crates/deep-hook/src/${file}`, import.meta.url), `${JSON.stringify(value, null, 1)}\n`);
write('actions.json', { tools: actionToolList(), codes: CODES, instructions: instructionsFor('deep-actions') });
write('deep.json', { tools: toolList(), instructions: instructionsFor('deep') });
const resources = deepResources();
const texts = Object.fromEntries(resources.flatMap(({ uri }) => {
  const [, kind, name] = /^deep:\/\/(examples|guides)\/(.+)$/.exec(uri) ?? [];
  return kind ? [[uri, kind === 'examples' ? JSON.stringify(example(name).document) : guide(name).text]] : [];
}));
const [a, b, c] = ['\u0001', '\u0002', '\u0003'];
const llms = { page: llmsPage(a, b, c), noSpec: NO_SPEC, checks: [checksLine([], []), checksLine([a], []), checksLine([a], [b])], packs: [packsLine([]), packsLine([a])] };
write('resources.json', { resources, texts, llms });
