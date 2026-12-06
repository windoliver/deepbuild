import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, AC3, AC4, AC5, shippedFills } from '../3233/helpers.ts';
import { contrast, driveProblems, failingFills, FLOOR, listingProblems, loadRefuses, loads, names, packRefuses, stillLoads } from '../3233/judges.ts';
import { copyFixture, keys, probed } from './helpers.mjs';

const NODE = 'refresh-control';
const KEY_TWICE_PLANT = 'panel-key-twice';
const seen = new Map();
const of = (name, fixture = name, installedAt, theme) => {
  if (!seen.has(name)) seen.set(name, probed(copyFixture(fixture, installedAt), theme));
  return seen.get(name);
};

test(`AC2 ${AC2} a div that takes a press and holds no text is refused at pack check and again at load, naming the node and no_name`, () => {
  const want = { code: 'no_name', node: NODE };
  assert.deepEqual([...packRefuses('nameless-press', of('nameless-press'), want), ...loadRefuses('nameless-press', of('nameless-press'), want)], []);
});

test(`AC2 ${AC2} the same div holding the text "Refresh" loads`, () => {
  assert.deepEqual(loads('named-press', of('named-press'), 'Refresh'), []);
});

test(`AC2 ${AC2} a Button whose only label is "button" is refused at pack check and at load, naming the node and no_name`, () => {
  const want = { code: 'no_name', node: 'button' };
  assert.deepEqual([...packRefuses('button-label', of('button-label'), want), ...loadRefuses('button-label', of('button-label'), want)], []);
});

test(`AC3 ${AC3} text #9a9a9a on a bg of #ffffff is refused at pack check and at load, naming both colors and the ratio under 4.5`, () => {
  const ratio = contrast('#9a9a9a', '#ffffff');
  assert.ok(ratio < FLOOR);
  const want = { code: 'low_contrast', colors: ['#9a9a9a', '#ffffff'], ratio };
  assert.deepEqual([...packRefuses('faint-text', of('faint-text'), want), ...loadRefuses('faint-text', of('faint-text'), want)], []);
});

test(`AC3 ${AC3} the same text as #595959 loads`, () => {
  assert.ok(contrast('#595959', '#ffffff') >= FLOOR);
  assert.deepEqual(loads('clear-text', of('clear-text'), 'Status'), []);
});

test(`AC3 ${AC3} a panel that sets only text_color to #cccccc is refused at pack check and at load, naming the look's fill and the theme where it fails`, () => {
  const failing = failingFills('#cccccc', shippedFills());
  assert.ok(failing.length > 0);
  const theme = failing[0].theme;
  const want = { code: 'low_contrast', theme, fills: failing.filter((pair) => pair.theme === theme).map(({ fill, color }) => ({ fill, color })) };
  const drawnDark = of('text-color-only', 'text-color-only', undefined, 'dark');
  assert.deepEqual([...packRefuses('text-color-only', drawnDark, want), ...loadRefuses('text-color-only', drawnDark, want)], []);
});

test(`AC4 ${AC4} a div that takes a press and can't take focus is refused at pack check and at load with pointer_only, naming the node`, () => {
  const want = { code: 'pointer_only', node: NODE };
  assert.deepEqual([...packRefuses('pointer-only', of('pointer-only'), want), ...loadRefuses('pointer-only', of('pointer-only'), want)], []);
});

test(`AC4 ${AC4} with focus it loads, and in a replica Tab reaches it and Enter, then Space, each run its handler exactly once`, () => {
  assert.deepEqual(loads('named-press', of('named-press'), 'Refresh'), []);
  assert.deepEqual(driveProblems('the replica', keys(copyFixture('named-press'))), []);
});

test(`AC4 ${AC4} planted: a replica that runs the handler on both key down and key up fails, naming the count`, () => {
  const dir = copyFixture('named-press');
  assert.deepEqual(driveProblems('the replica', keys(dir)), [], 'the real replica must pass the judge before its plant means anything');
  const problems = driveProblems('the planted host', keys(dir, KEY_TWICE_PLANT));
  assert.deepEqual(problems.filter((problem) => problem.startsWith('BLOCKED')), []);
  assert.ok(problems.join('\n').includes('the planted host: Enter ran the handler 2 times, not exactly once'), problems.join('\n'));
});

test(`AC5 ${AC5} a panel installed against revision 1 that holds a nameless press still loads, and what panel@1 says of it for its listing names the finding`, () => {
  const installed = of('installed-at-1', 'nameless-press', 1);
  const want = { code: 'no_name', node: NODE };
  assert.deepEqual([...stillLoads('installed-at-1', 'the loader', installed?.load), ...listingProblems('installed-at-1', installed, want)], []);
});

test(`AC5 ${AC5} planted: a loader that drops the record of the earlier install refuses it, and the judge fails it, naming the panel`, () => {
  assert.deepEqual(stillLoads('installed-at-1', 'the loader', of('installed-at-1', 'nameless-press', 1)?.load), []);
  const planted = of('installed-at-1-planted', 'nameless-press')?.load;
  const problems = stillLoads('installed-at-1', 'the planted host', planted);
  assert.notDeepEqual(problems, []);
  assert.ok(names(planted?.error ?? '', 'no_name'), `refused for another reason than the rule: ${planted?.error ?? ''}`);
  assert.ok(problems.join('\n').includes('installed-at-1: the planted host refused at load a panel installed against revision 1'));
});

test(`AC5 ${AC5} an update of that panel with the node unchanged is refused at pack check, naming the node and no_name`, () => {
  assert.deepEqual(packRefuses('update-of-installed', of('update-of-installed', 'nameless-press'), { code: 'no_name', node: NODE }), []);
});
