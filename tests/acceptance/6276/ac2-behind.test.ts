import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { AC, CHECK, RECORD, REPO, TIMEOUT, TOOL, TOOL_FOLDER, built, caught, changedIn, checkTool, checkoutCopy, none, passFaults, plantFaults, sha256, tempFolder } from './helpers.ts';

const LINKED = ['crates/deep-physics-rapier', 'crates/deep-canvas-physics', 'crates/deep-logic', 'crates/deep-play', 'vendor/rapier3d'];
const READS_NO_SOURCE = `
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const root = process.argv[process.argv.indexOf('--root') + 1];
console.log('PASS train-tool: ' + JSON.parse(readFileSync(join(root, '${RECORD}'), 'utf8')).tool);
`;

it(`${AC[2]} the tool passes its check as built, in the checkout and in a copy, and a change to any crate it links fails it, naming the tool, the crate and the rebuild command`, () => {
  const { tool, wasm } = built();
  expect({ tool, wasm }, `${RECORD} is of the tool in ${TOOL_FOLDER}`).toEqual({ tool: TOOL, wasm: sha256(join(REPO, TOOL_FOLDER, 'logic_bg.wasm')) });
  const root = checkoutCopy();
  const faults = [...passFaults('the checkout', checkTool()), ...passFaults('an untouched copy', checkTool(root))];
  for (const folder of LINKED) {
    const undo = changedIn(root, folder);
    faults.push(...plantFaults(folder, checkTool(root)));
    undo();
  }
  none([...faults, ...passFaults('the copy with every change undone', checkTool(root))], CHECK);
}, TIMEOUT);

it(`${AC[2]} the check is a command of the lint lane`, async () => {
  const { checks } = await import(join(REPO, 'scripts/lanes.mjs')) as { checks: { name: string; commands: string[][] }[] };
  const lint = checks.find((lane) => lane.name === 'lint')!.commands.map((command) => command.slice(1).join(' '));
  expect(lint).toContain(CHECK);
}, TIMEOUT);

it(`${AC[2]} planted: a check that reads the record and no source is caught, passing a changed physics crate`, () => {
  const blind = join(tempFolder('blind'), 'reads-no-source.mjs');
  writeFileSync(blind, READS_NO_SOURCE);
  const root = checkoutCopy();
  changedIn(root, LINKED[0]!);
  caught(plantFaults(LINKED[0]!, checkTool(root, blind)), 'a check that reads no source');
}, TIMEOUT);
