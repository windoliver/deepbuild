import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { AC, REPO, TIMEOUT, none, sha256, tempFolder } from './helpers.ts';
import { CHECK, LINKED, MODULE, RECORD, built, changedFileFaults, checked, copyOfWhatTheRecordNames, passFaults, replacedModuleFaults } from './record.ts';

const READS_THE_RECORD_ALONE = `
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const root = process.argv[process.argv.indexOf('--root') + 1];
console.log('PASS player-sound: ' + JSON.parse(readFileSync(join(root, '${RECORD}'), 'utf8')).module);
`;

it(`${AC[2]} the sound module passes its check as built, and a change to a file it links or another module in its place fails it, naming the module, the crate that changed and the rebuild command`, () => {
  const { module, wasm } = built();
  expect({ module, wasm }, `${RECORD} is of the module the export carries`).toEqual({ module: MODULE, wasm: sha256(readFileSync(join(REPO, MODULE))) });
  const root = copyOfWhatTheRecordNames();
  none([
    ...passFaults('the unchanged checkout', checked()),
    ...passFaults('an unchanged copy', checked(root)),
    ...LINKED.flatMap((path) => changedFileFaults(root, path)),
    ...replacedModuleFaults(root),
    ...passFaults('the copy with every change undone', checked(root)),
  ], CHECK);
}, TIMEOUT);

it(`${AC[2]} the lint lane runs the check`, async () => {
  const { checks } = await import(join(REPO, 'scripts/lanes.mjs')) as { checks: { name: string; commands: string[][] }[] };
  const lint = checks.find((lane) => lane.name === 'lint')!.commands.map((command) => command.slice(1).join(' '));
  expect(lint).toContain(CHECK);
}, TIMEOUT);

it(`${AC[2]} planted: a check that reads the record alone is caught, passing a changed file and another module`, () => {
  const wrong = join(tempFolder('wrong-check'), 'reads-the-record-alone.mjs');
  writeFileSync(wrong, READS_THE_RECORD_ALONE);
  const root = copyOfWhatTheRecordNames();
  expect(passFaults('an unchanged copy', checked(root, wrong)), 'the wrong check runs').toEqual([]);
  expect(changedFileFaults(root, LINKED[0]!, wrong), 'a changed file is caught').toHaveLength(1);
  expect(replacedModuleFaults(root, wrong), 'another module is caught').toHaveLength(1);
}, TIMEOUT);
