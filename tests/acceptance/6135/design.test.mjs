import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { CHECKOUT } from './helpers.mjs';

const HEADING = 'Decided for the web player';
const RULING = [
  ['the route taken, scripts/player-merge.mjs', /player-merge\.mjs/],
  ['the refs it moves, refs/player/<set>', /refs\/player\//],
  ['the build it runs, scripts/player-wasm.mjs', /player-wasm\.mjs/],
];
const NOT_TAKEN = [
  ['the route of a pull request that leaves the dist files alone, with main built after the landing by the main watch\'s tick', /\btick\b/i],
  ['the route of bytes named by a digest of their sources', /\bdigest\b/i],
  ['the route of a git merge driver', /merge driver/i],
  ['why they are not taken', /\b(?:since|because)\b/i],
];

function rowsUnder(text, heading) {
  const rows = [];
  let inside = false;
  for (const line of text.split('\n')) {
    const title = /^#{1,6}\s+(.*)$/.exec(line);
    if (title) inside = title[1].trim() === heading;
    else if (inside && line.startsWith('|')) rows.push(line);
  }
  return rows;
}

test('#6135.dee69763 a row under Decided for the web player records the ruling on how a branch that builds the web player takes main, with the routes not taken and why', () => {
  const rows = rowsUnder(readFileSync(join(CHECKOUT, 'docs', 'technical-design.md'), 'utf8'), HEADING);
  assert.ok(rows.length > 0, `docs/technical-design.md has a table under ### ${HEADING}`);
  const ruling = rows.filter((row) => RULING.every(([, word]) => word.test(row)));
  assert.ok(ruling.length > 0, `a row under ${HEADING} states the ruling, naming ${RULING.map(([what]) => what).join(', ')}; the rows:\n${rows.map((row) => row.slice(0, 200)).join('\n')}`);
  const missing = ruling.map((row) => {
    const at = row.search(/\bnot taken\b/i);
    const rest = at < 0 ? '' : row.slice(at);
    return at < 0 ? ['the words "not taken"'] : NOT_TAKEN.filter(([, word]) => !word.test(rest)).map(([what]) => what);
  });
  assert.ok(missing.some((list) => list.length === 0), `the ruling's row names, after "Not taken", each route not taken and why; missing: ${missing.map((list) => list.join(', ')).join(' | ')}`);
});
