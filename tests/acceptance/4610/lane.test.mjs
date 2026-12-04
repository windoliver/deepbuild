import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { checks } from '../../../scripts/lanes.mjs';
import { CRITERIA, emptyGitFolder, start, withHome, writeFiles } from './helpers.mjs';

const ROOT_ARG = "const root = process.argv[process.argv.indexOf('--root') + 1];";

const PLANTED = {
  'scripts/passes-at-nothing.mjs': `${ROOT_ARG}\nconsole.log('PASS nothing: 0 files under crates read');\n`,
  'scripts/throws-at-nothing.mjs': `import { readdirSync } from 'node:fs';\n${ROOT_ARG}\nconsole.log(\`PASS thrown: \${readdirSync(\`\${root}/crates\`).length} files read\`);\n`,
  'scripts/says-blocked.mjs': `import { appendFileSync, readdirSync } from 'node:fs';\n${ROOT_ARG}\nappendFileSync(new URL('../started.txt', import.meta.url), \`\${readdirSync(root).filter((name) => name !== '.git').length} entries\\n\`);\nconsole.log(\`BLOCKED planted: \${root} holds no crates\\n  Fix: give it a checkout\`);\nprocess.exit(2);\n`,
  'scripts/takes-no-folder.mjs': `import { appendFileSync } from 'node:fs';\nappendFileSync(new URL('../unrooted.txt', import.meta.url), 'started\\n');\nconsole.log('PASS unrooted');\n`,
};

function lanesWith(scripts) {
  const commands = scripts.map((script) => `[process.execPath, 'scripts/${script}.mjs']`).join(', ');
  return `export const checks = [{ name: 'test', commands: [[process.execPath, 'scripts/passes-at-nothing.mjs']] }, { name: 'lint', commands: [${commands}] }];\n`;
}

function plantedCheckout(home, scripts) {
  const root = emptyGitFolder(home);
  writeFiles(root, { ...PLANTED, 'scripts/lanes.mjs': lanesWith(scripts) });
  return root;
}

test(`${CRITERIA.lane} the lane's check fails a planted lint that prints PASS at an empty folder and one that throws there, naming each`, () => {
  withHome((home) => {
    const root = plantedCheckout(home, ['passes-at-nothing', 'throws-at-nothing', 'says-blocked']);
    const run = start('empty-root-lint.mjs', ['--root', root]);
    assert.equal(run.status, 1, run.shown);
    const failed = run.lines.filter((line) => line.startsWith('FAIL empty root:')).sort();
    assert.deepEqual(failed, [
      'FAIL empty root: scripts/passes-at-nothing.mjs exits 0 at an empty folder',
      'FAIL empty root: scripts/throws-at-nothing.mjs ends in a stack trace at an empty folder',
    ], run.shown);
  });
});

test(`${CRITERIA.lane} a planted lint lane entry that takes --root is started at an empty folder with no other edit, and one that names no --root is not`, () => {
  withHome((home) => {
    const root = plantedCheckout(home, ['says-blocked', 'takes-no-folder']);
    const run = start('empty-root-lint.mjs', ['--root', root]);
    assert.ok(run.lines.includes('PASS empty root: 1 scripts that take --root read nothing at an empty folder and say so'), run.shown);
    assert.equal(run.status, 0, run.shown);
    assert.equal(readFileSync(join(root, 'started.txt'), 'utf8'), '0 entries\n');
    assert.ok(!existsSync(join(root, 'unrooted.txt')), run.shown);
  });
});

test(`${CRITERIA.lane} the lint lane runs the lane's check, which passes the lane's list as it stands`, () => {
  const lint = checks.find(({ name }) => name === 'lint');
  assert.ok(lint.commands.some((command) => command[1] === 'scripts/empty-root-lint.mjs'), 'scripts/lanes.mjs lint lane does not list scripts/empty-root-lint.mjs');
  const run = start('empty-root-lint.mjs');
  assert.equal(run.status, 0, run.shown);
  assert.match(run.lines.at(-1), /^PASS empty root: [1-9]\d* scripts that take --root read nothing at an empty folder and say so$/, run.shown);
});
