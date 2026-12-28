// What deep-hook's MCP servers list (#824, #3504): the action tools, codes' pages and instructions (#2897) to
// crates/deep-hook/src/actions.json, the deep_* tools and instructions to deep.json, the deep:// pages to resources.json, from the built hub. Run after
// `npm run build -w @deepbuild/hub`; packages/hub/test/actions-server.test.ts fails while any holds anything else.
import { writeFileSync } from 'node:fs';
import { CODES } from '../packages/hub/dist/codes.js';
import { hookResources } from '../packages/hub/dist/llms.js';
import { actionToolList, instructionsFor, toolList } from '../packages/hub/dist/tools.js';

const write = (file, value) => writeFileSync(new URL(`../crates/deep-hook/src/${file}`, import.meta.url), `${JSON.stringify(value, null, 1)}\n`);
write('actions.json', { tools: actionToolList(), codes: CODES, instructions: instructionsFor('deep-actions') });
write('deep.json', { tools: toolList(), instructions: instructionsFor('deep') });
write('resources.json', hookResources());
