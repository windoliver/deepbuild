import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { REPO, run } from './helpers.mjs';

const FOLDERS = ['tests/acceptance/375/'];
const FILES = ['crates/deep-shell/tests/access.rs', 'crates/deep-shell/tests/text_layout.rs'];
const TESTS_OF = ['crates/deep-canvas-marks/src/layout.rs'];
const MARK = '#[cfg(test)]';

function mergeBase() {
  const r = run('git', ['merge-base', 'HEAD', 'origin/main'], REPO);
  assert.equal(r.status, 0, `INCONCLUSIVE: git merge-base HEAD origin/main failed: ${r.stderr}`);
  return r.stdout.trim();
}

function atBase(base, path) {
  const r = run('git', ['show', `${base}:${path}`], REPO, { encoding: 'buffer' });
  return r.status === 0 ? r.stdout : null;
}

function filesUnder(args) {
  const r = run('git', args, REPO);
  assert.equal(r.status, 0, `INCONCLUSIVE: git ${args.join(' ')} failed: ${r.stderr}`);
  return r.stdout.split('\0').filter(Boolean);
}

const testsPart = (text) => { const at = text.indexOf(MARK); return at === -1 ? null : text.slice(at); };

describe('#4817.4344b29e the layout fixtures and the accessibility suite give the base\'s results on the change', () => {
  it('#4817.4344b29e no layout fixture or accessibility test is re-recorded: tests/acceptance/375/, deep-shell\'s access and text_layout tests and the tests of deep-canvas-marks\' layout are the merge base\'s', () => {
    const base = mergeBase();
    const changed = [];
    for (const folder of FOLDERS) {
      const then = filesUnder(['ls-tree', '-r', '-z', '--name-only', base, '--', folder]);
      const now = filesUnder(['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', folder]);
      for (const path of new Set([...then, ...now])) {
        const old = atBase(base, path);
        const file = join(REPO, path);
        if (!old || !existsSync(file) || !old.equals(readFileSync(file))) changed.push(path);
      }
    }
    for (const path of FILES) {
      const old = atBase(base, path);
      assert.ok(old, `INCONCLUSIVE: the merge base ${base} has no ${path}`);
      if (!existsSync(join(REPO, path)) || !old.equals(readFileSync(join(REPO, path)))) changed.push(path);
    }
    for (const path of TESTS_OF) {
      const old = atBase(base, path);
      const then = old && testsPart(old.toString('utf8'));
      assert.ok(then, `INCONCLUSIVE: the merge base ${base} has no ${MARK} module in ${path}`);
      if (!existsSync(join(REPO, path)) || testsPart(readFileSync(join(REPO, path), 'utf8')) !== then) changed.push(`${path} (its ${MARK} module)`);
    }
    assert.deepEqual(changed, [], `#4817.4344b29e: layout fixtures or accessibility tests that differ from the merge base ${base}`);
  });
});
