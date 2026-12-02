import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';

const [under, how] = process.argv.slice(2);
const lanes = await import(new URL('../../../../scripts/lanes.mjs', import.meta.url).href);
const folder = resolve(lanes.lanesFolder());
if (!folder.startsWith(resolve(under) + sep)) {
  process.stdout.write(`${JSON.stringify({ refused: 'scripts/lanes.mjs keeps its records outside the home this test gave it, so none was written' })}\n`);
  process.exit(3);
}
const tree = (letter) => letter.repeat(40);
const windows = (of) => lanes.writeRecord('unit', 'PASS', of, [{ id: 'tests/acceptance/1355/lanes.test.ts › a check each machine runs', state: 'PASS' }]);
const macs = (file) => JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), host: 'reference-mac', platform: 'darwin-arm64' });
const ownStates = (of) => {
  const states = readdirSync(folder).filter((name) => name.startsWith(`${of}-`)).map((name) => JSON.parse(readFileSync(join(folder, name), 'utf8')).state);
  return { states: { unit: lanes.worst(states) ?? 'PASS' } };
};
const merge = how === 'reads-each-record-alone' ? ownStates : lanes.mergeRecords;

windows(tree('a'));
const macOnly = windows(tree('b'));
writeFileSync(macOnly, macs(macOnly));
const both = windows(tree('c'));
writeFileSync(join(dirname(both), `${tree('c')}-unit-reference-mac.json`), macs(both));
const state = (of) => merge(of).states.unit;
process.stdout.write(`${JSON.stringify({ windowsOnly: state(tree('a')), macOnly: state(tree('b')), both: state(tree('c')) })}\n`);
