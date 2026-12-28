import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const PHRASES_GONE = '#1917.951b9ad1';
const ISSUES_NAMED = '#1917.bace039e';
const DESIGN = 'docs/technical-design.md';
const PHRASES = ['until a time you pick', 'Send stays off', 'only after one ask about it', 'which is your Esc in its focused terminal tab', 'three levels deep'];
const REPLACED = [
  ['An ask, and your answer getting back', [1462]],
  ['First-party extensions', [1462, 2022]],
  ['Extension API', [574, 1342], [1587]],
  ['What done means, fixed at the start', [303]],
  ['Threats', [303]],
  ['One hub per user', [1100]],
  ['Plan usage', [2005]],
  ['Sessions that know about each other', [1096]],
];
const ADDED = [[1461], [1807], [576, 578], [1608, 578], [1574], [1538, 1809], [58]];

const design = readFileSync(new URL(`../../../${DESIGN}`, import.meta.url), 'utf8');

function linesOutsideFencedCode() {
  const found = [];
  let fence;
  for (const line of design.split('\n')) {
    const mark = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (fence) {
      if (mark && mark[1][0] === fence[0] && mark[1].length >= fence.length && !mark[2].trim()) fence = undefined;
    } else if (mark) fence = mark[1];
    else found.push(line);
  }
  return found;
}

const headingLevel = (line) => line.match(/^(#{1,6})\s/)?.[1].length;

function linesUnderHeading(start) {
  const lines = linesOutsideFencedCode();
  const from = lines.findIndex((line) => headingLevel(line) && line.replace(/^#+\s+/, '').startsWith(start));
  assert.ok(from >= 0, `${DESIGN} has no heading that starts "${start}", so its changed line can't be found`);
  const to = lines.findIndex((line, index) => index > from && headingLevel(line) <= headingLevel(lines[from]));
  return lines.slice(from + 1, to === -1 ? lines.length : to);
}

const names = (line, issue) => new RegExp(`(?<![&\\w])#${issue}(?!\\w)`).test(line);
const setsNoLineNames = (lines, sets) => sets
  .filter((issues) => !lines.some((line) => issues.every((issue) => names(line, issue))))
  .map((issues) => issues.map((issue) => `#${issue}`).join(' with '));
const assertNone = (found, what) => assert.ok(!found.length, `${what} ${found.join('; ')}`);

test(`${PHRASES_GONE} the design holds none of the five phrases`, () => {
  const left = design.split('\n').flatMap((line, index) => PHRASES.filter((phrase) => line.includes(phrase)).map((phrase) => `${DESIGN}:${index + 1} "${phrase}"`));
  assertNone(left, 'the design still holds');
});

test(`${ISSUES_NAMED} under each heading the Scope names, a line names the issues that set its changed line`, () => {
  const unnamed = REPLACED.flatMap(([heading, ...sets]) => setsNoLineNames(linesUnderHeading(heading), sets).map((issues) => `${issues} (${heading})`));
  assertNone(unnamed, 'no line under its heading names');
});

test(`${ISSUES_NAMED} a line of the design names the issues that set each rule the Scope adds`, () => {
  assertNone(setsNoLineNames(linesOutsideFencedCode(), ADDED), 'no line of the design names');
});
