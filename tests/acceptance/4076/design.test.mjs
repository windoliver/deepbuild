import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { CHECKOUT, CRITERIA } from './helpers.mjs';

const WORDS = [
  ['the ref the bytes are kept on', /refs\/player\//],
  ['the record that names them by hash', /sets\.json/],
  ['the routes not taken', /\bnot taken\b/i],
  ['the route of building them on each machine', /\b(?:each|every) machine\b/i],
  ['the route of keeping them committed', /\bcommitted\b/i],
];

function decidedRows() {
  const rows = [];
  for (const name of readdirSync(join(CHECKOUT, 'docs')).filter((file) => file.endsWith('.md'))) {
    let depth = 0;
    for (const line of readFileSync(join(CHECKOUT, 'docs', name), 'utf8').split('\n')) {
      const heading = /^(#{1,6})\s+(.*)$/.exec(line);
      if (heading) depth = /^Decided\b/.test(heading[2]) ? heading[1].length : depth && heading[1].length > depth ? depth : 0;
      else if (depth && line.startsWith('|')) rows.push({ name, row: line });
    }
  }
  return rows;
}

test(`${CRITERIA.design} a row under a Decided heading of the design states where the web player's built sets are kept, out of main's tree and history on refs/player/<set> and named in sets.json, with the two routes not taken`, () => {
  const rows = decidedRows().filter(({ row }) => /player/i.test(row));
  const ruling = rows.filter(({ row }) => WORDS.every(([, word]) => word.test(row)));
  const nearest = rows.map(({ name, row }) => `${name}: missing ${WORDS.filter(([, word]) => !word.test(row)).map(([what]) => what).join(', ')}: ${row.slice(0, 200)}`);
  assert.ok(ruling.length > 0, `a row under a Decided heading in docs/ states the ruling, naming ${WORDS.map(([what]) => what).join(', ')}; rows that name the player:\n${nearest.join('\n') || 'none'}`);
});
