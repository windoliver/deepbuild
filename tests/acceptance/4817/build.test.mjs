import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CHECK, MAC, REPO, exportCommit, fromOutside, metadata, remove, runCheck } from './helpers.mjs';

const ISSUE_BASE = '705300a61';
const BASE = 'a6fed84d0';
const BASE_COUNT = 477;
const OLDER = ['block2 0.5.1', 'objc-sys 0.3.5', 'objc2 0.5.3', 'objc2-app-kit 0.2.2', 'objc2-core-data 0.2.2', 'objc2-core-image 0.2.2', 'objc2-foundation 0.2.2', 'objc2-metal 0.2.2', 'objc2-quartz-core 0.2.2'];

const major = (version) => version.split('.').slice(0, 2).join('.');
const olderGeneration = (p) => p.name === 'objc-sys'
  || ((p.name === 'objc2' || p.name === 'block2') && major(p.version) === '0.5')
  || (p.name.startsWith('objc2-') && p.name !== 'objc2-encode' && major(p.version) === '0.2');

function judge(meta) {
  return {
    taffy: meta.packages.filter((p) => p.name === 'taffy').map((p) => p.version).sort(),
    older: meta.packages.filter(olderGeneration).map((p) => `${p.name} ${p.version}`).sort(),
  };
}

const dirs = [];
after(() => { for (const dir of dirs) remove(dir); });

describe('#4817.13ab612d cargo metadata for this Mac lists one taffy and no crate of the older bindings generation', () => {
  it('#4817.13ab612d cargo metadata --filter-platform aarch64-apple-darwin for this tree lists one taffy and no objc2 0.5, block2 0.5, objc-sys or objc2-* 0.2 crate', () => {
    const { taffy, older } = judge(metadata(REPO));
    assert.equal(taffy.length, 1, `#4817.13ab612d: cargo metadata for ${MAC} lists taffy at ${taffy.length} versions (${taffy.join(', ')}), not one`);
    assert.deepEqual(older, [], `#4817.13ab612d: cargo metadata for ${MAC} lists crates of the older bindings generation`);
  });

  it('#4817.13ab612d the same reading of the issue\'s merge base names two taffy and the nine crates of the older bindings generation', () => {
    const dir = exportCommit(ISSUE_BASE, 'deep-4817-issue-base-');
    dirs.push(dir);
    const { taffy, older } = judge(metadata(dir));
    assert.deepEqual(taffy, ['0.14.0', '0.15.1'], `#4817.13ab612d: at ${ISSUE_BASE} the reading names taffy 0.14.0 and 0.15.1`);
    assert.deepEqual(older, OLDER, `#4817.13ab612d: at ${ISSUE_BASE} the reading names the nine crates the issue lists`);
  });
});

describe('#4817.56b948fa the crates built for this Mac number at least ten fewer than on the merge base, counted by the check', () => {
  it(`#4817.56b948fa this tree builds at most ${BASE_COUNT - 10} crates from outside crates/ for aarch64-apple-darwin (the merge base ${BASE} builds ${BASE_COUNT}), and ${CHECK} prints that count`, () => {
    const count = fromOutside(metadata(REPO)).length;
    assert.ok(count <= BASE_COUNT - 10, `#4817.56b948fa: ${MAC} builds ${count} crates from outside crates/; the merge base ${BASE} builds ${BASE_COUNT}, so at most ${BASE_COUNT - 10} are allowed`);
    assert.ok(existsSync(join(REPO, CHECK)), `#4817.56b948fa: the check ${CHECK} (README: the check) does not exist, so nothing counts the crates`);
    const check = runCheck(REPO);
    const counted = [...check.stdout.matchAll(new RegExp(`crate-copies: ${MAC} builds (\\d+) crates`, 'g'))].map((m) => Number(m[1]));
    assert.deepEqual(counted, [count], `#4817.56b948fa: ${CHECK} prints one line "crate-copies: ${MAC} builds ${count} crates …"; it printed ${JSON.stringify(check.findings)}`);
  });
});
