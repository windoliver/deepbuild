import assert from 'node:assert/strict';
import test from 'node:test';
import { ADR, GOES, NAME_MEANS, SKILL, STAYS, blocks, readHere, section } from './helpers.mjs';

const CARRIES = [/\b(?:re)?nam(?:e|es|ed|ing)\b/i, /\btyped?\b|\btypes\b/i, /\btests?\b/i];

test('#3456.8da3b67b docs/adr/0001 states under Decisions that a comment saying what a name means goes, the name, the type and a test carrying the meaning, and has no Open section', () => {
  const text = readHere(ADR);
  const open = text.split('\n').filter((line) => /^#+\s+Open\b/i.test(line));
  assert.deepEqual(open, [], `${ADR} still has an Open section`);
  const decisions = section(text, /^#+\s+Decisions?\b/i);
  assert.ok(decisions !== null, `${ADR} has no Decisions section; its headings:\n${text.split('\n').filter((line) => /^#+\s/.test(line)).join('\n')}`);
  const ruled = blocks(decisions).filter((block) => NAME_MEANS.test(block));
  assert.ok(ruled.length, `nothing under ${ADR}'s Decisions speaks of a comment that says what a name means:\n${decisions}`);
  const goes = ruled.filter((block) => GOES.test(block) && !STAYS.test(block) && CARRIES.every((carrier) => carrier.test(block)));
  assert.ok(goes.length, `no passage under ${ADR}'s Decisions says such a comment goes, with the name, the type and a test carrying the meaning (matched: ${GOES}, none of ${STAYS}, and each of ${CARRIES.join(' ')}); the passages on it:\n${ruled.join('\n---\n')}`);
  const rows = text.split('\n').filter((line) => line.startsWith('|') && NAME_MEANS.test(line) && (STAYS.test(line) || !GOES.test(line)));
  assert.deepEqual(rows, [], `${ADR}'s table still keeps a comment that says what a name means`);
});

const EXAMPLES = [
  { name: 'mb', symbol: /`mb\b/, gloss: 'Its expected peak, in MB' },
  { name: 'needed?', symbol: /`needed\b/, gloss: 'The clean runs it needs, one when absent' },
  { name: 'blanked', symbol: /`blanked\b/, gloss: 'the command with the text of each quoted span blanked' },
];

const context = (all, at) => (at > 0 && /:\s*$/.test(all[at - 1]) ? `${all[at - 1]}\n${all[at]}` : all[at]);

test("#3456.cfe6557b the comment pass's written steps give the ruling's answer for mb, needed? and blanked: the comment goes, and the name, the type or a test carries it", () => {
  const text = readHere(SKILL);
  const all = blocks(text);
  const kept = text.split('\n').filter((line) => (NAME_MEANS.test(line) && STAYS.test(line)) || /#3456 is ruled|until #3456\b/.test(line));
  assert.deepEqual(kept, [], `${SKILL} still leaves a comment that says what a name means where it is`);
  const rows = text.split('\n').filter((line) => line.startsWith('|') && NAME_MEANS.test(line));
  assert.ok(rows.length && rows.every((row) => GOES.test(row)), `${SKILL}'s sort table has no row saying a comment that says what a name means goes; its rows on it:\n${rows.join('\n')}`);
  const missing = [];
  for (const { name, symbol, gloss } of EXAMPLES) {
    const found = all.map((block, at) => (symbol.test(block) ? context(all, at) : null)).filter(Boolean);
    const answered = found.filter((passage) => GOES.test(passage) && !STAYS.test(passage) && CARRIES.some((carrier) => carrier.test(passage)));
    if (!answered.length) missing.push(`${name} ("${gloss}"): ${found.length ? `its passages give no answer that it goes and what carries it:\n${found.join('\n---\n')}` : `${SKILL} names no \`${name}\``}`);
  }
  assert.deepEqual(missing, [], `${SKILL} doesn't give the ruling's answer for each of the three examples`);
});
