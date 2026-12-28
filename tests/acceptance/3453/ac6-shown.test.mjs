import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { CRITERION, ESC, ID, REPO, SUITE, inconclusive, referenceMacProblem, removeScratch, sha256, trueColorBytes, withReplica } from './helpers.mjs';

after(removeScratch);

const NAMES = { light: 'terminal-tab-light.png', dark: 'terminal-tab-dark.png' };
const NORMAL = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'].map((n, i) => `${ESC}[3${i}m${n}${ESC}[0m`).join(' ');
const BRIGHT = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'].map((n, i) => `${ESC}[9${i}m${n}${ESC}[0m`).join(' ');
const SAMPLE = `hello\r\n${NORMAL}\r\n${BRIGHT}\r\n${trueColorBytes()} true color\r\n${ESC}[1mbold${ESC}[0m ${ESC}[7minverse${ESC}[0m $ `;
const sorted = (files) => JSON.stringify(Object.fromEntries(Object.entries(files ?? {}).sort()));

describe(CRITERION.ac6, () => {
  test(`${ID.ac6} the run pictures a running session's Terminal tab from the replica at the reference window in light and in dark, judged only by the recorded taste call on exactly those pictures`, { timeout: 180 * 60_000 }, async () => {
    const why = referenceMacProblem();
    if (why) inconclusive(`the screenshots are taken on the reference Mac; ${why}`);
    const dir = process.env.DA3453_SCREENS ?? join(REPO, 'target', 'acceptance', '3453');
    mkdirSync(dir, { recursive: true });
    const files = {};
    for (const theme of ['light', 'dark']) {
      await withReplica(theme, async (r) => {
        await r.write(SAMPLE);
        await r.openTerminalTab();
        const shot = await r.screenshot();
        assert.deepEqual([shot.w, shot.h], [3024, 1964], `the ${theme} picture is the reference window at 2x`);
        copyFileSync(shot.path, join(dir, NAMES[theme]));
        files[NAMES[theme]] = sha256(readFileSync(join(dir, NAMES[theme])));
      });
    }
    writeFileSync(join(dir, 'run.json'), `${JSON.stringify({ issue: 3453, files: Object.keys(files).sort() }, null, 2)}\n`);
    files['run.json'] = sha256(readFileSync(join(dir, 'run.json')));
    const listed = Object.entries(files).map(([n, h]) => `  ${join(dir, n)}  ${h}`).join('\n');
    console.log(`${ID.ac6}: pictures taken from the replica at the reference window:\n${listed}`);
    const taste = JSON.parse(readFileSync(join(SUITE, 'TASTE.json'), 'utf8'));
    if (!taste.verdict) inconclusive(`no taste call is recorded in tests/acceptance/3453/TASTE.json; attach these to the PR, show them in the session and record the call:\n${listed}`);
    if (sorted(taste.files) !== sorted(files)) inconclusive(`TASTE.json's call is on other pictures (${sorted(taste.files)}) than this run's:\n${listed}`);
    assert.ok(['looks_right', 'looks_wrong'].includes(taste.verdict), `TASTE.json's verdict is looks_right or looks_wrong, not ${JSON.stringify(taste.verdict)}`);
    assert.ok(typeof taste.who === 'string' && taste.who.trim() !== '' && !Number.isNaN(Date.parse(taste.when)), 'TASTE.json says who made the call and when');
    assert.equal(taste.verdict, 'looks_right', `the recorded taste call says it looks wrong: ${taste.note ?? ''}`);
  });
});
