// What deep-hook's MCP servers list (#824, #3504, #2897), from the built hub, to crates/deep-hook/src: the action tools
// and codes' pages to actions.json, the deep_* tools to deep.json, the deep:// pages to resources.json. Run after
// `npm run build -w @deepbuild/hub`; packages/hub/test/actions-server.test.ts fails while any holds anything else.
import { writeFileSync } from 'node:fs';
import { CODES } from '../packages/hub/dist/codes.js';
import { hookResources } from '../packages/hub/dist/llms.js';
import { actionToolList, instructionsFor, leanData, toolList } from '../packages/hub/dist/tools.js';

const write = (file, value) => writeFileSync(new URL(`../crates/deep-hook/src/${file}`, import.meta.url), `${JSON.stringify(value, null, 1)}\n`);
write('actions.json', { tools: actionToolList(), codes: CODES, instructions: instructionsFor('deep-actions') });
write('deep.json', { tools: toolList(), instructions: instructionsFor('deep') });
write('lean.json', leanData());
write('resources.json', hookResources());
