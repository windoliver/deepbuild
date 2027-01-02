// Every agent session reads the whole skill, so it is short (#5284): what no tool teaches, the guides' names and one
// craft line, as scripts/skill.mjs writes it. The craft guide deep_kinds serves is the one that script writes from
// craft.json (#2697), so a check added there can't leave it stale.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { generate } from '../scripts/skill.mjs';

test('the skill a session loads is the one scripts/skill.mjs generates', () => {
  const installed = readFileSync(new URL('../skills/deepbuild/SKILL.md', import.meta.url), 'utf8');
  assert.equal(installed, generate().skill, 'run node scripts/skill.mjs after changing the skill\'s text');
});

test('the installed craft guide is the one scripts/skill.mjs generates from craft.json', () => {
  const installed = readFileSync(new URL('../crates/deep-show/gallery/craft.md', import.meta.url), 'utf8');
  assert.equal(installed, generate().guide, 'run node scripts/skill.mjs after changing crates/deep-canvas/src/craft.json');
});
