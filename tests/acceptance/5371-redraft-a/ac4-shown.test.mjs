import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { ESC, REPO, SUITE, inconclusive, referenceMacProblem, removeScratch, sha256, withReplica } from './helpers.mjs';

after(removeScratch);

const NAMES = { light: 'terminal-tab-light.png', dark: 'terminal-tab-dark.png' };
const SAMPLE = `hello\r\nplain text\r\n${ESC}[1mbold text${ESC}[0m\r\nplain ${ESC}[1mbold${ESC}[0m plain ${ESC}[1mBOLD 0123${ESC}[0m\r\nABC abc ${ESC}[1mABC abc${ESC}[0m $ `;
const sorted = (files) => JSON.stringify(Object.fromEntries(Object.entries(files ?? {}).sort()));

describe('Shown to you: pictures of the tab with plain and bold text in light and dark, one taste call', () => {
  test('#5371.ea3cba18 the run pictures the Terminal tab with plain and bold text from the replica at the reference window in light and in dark, judged only by the recorded taste call on exactly those pictures', { timeout: 180 * 60_000 }, async () => {
    const why = referenceMacProblem();
    if (why) inconclusive(`the pictures are taken on the reference Mac; ${why}`);
    const dir = join(REPO, 'target', 'acceptance', '5371-redraft-a');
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
    writeFileSync(join(dir, 'run.json'), `${JSON.stringify({ issue: 5371, files: Object.keys(files).sort() }, null, 2)}\n`);
    files['run.json'] = sha256(readFileSync(join(dir, 'run.json')));
    const listed = Object.entries(files).map(([n, h]) => `  ${join('target', 'acceptance', '5371-redraft-a', n)}  ${h}`).join('\n');
    console.log(`pictures taken from the replica at the reference window:\n${listed}`);
    const taste = JSON.parse(readFileSync(join(SUITE, 'TASTE.json'), 'utf8'));
    if (!taste.verdict) inconclusive(`no taste call is recorded in tests/acceptance/5371-redraft-a/TASTE.json; attach these to the PR, show them in the session and record the call:\n${listed}`);
    if (sorted(taste.files) !== sorted(files)) inconclusive(`TASTE.json's call is on other pictures (${sorted(taste.files)}) than this run's:\n${listed}`);
    assert.ok(['looks_right', 'looks_wrong'].includes(taste.verdict), `TASTE.json's verdict is looks_right or looks_wrong, not ${JSON.stringify(taste.verdict)}`);
    assert.ok(typeof taste.who === 'string' && taste.who.trim() !== '' && !Number.isNaN(Date.parse(taste.when)), 'TASTE.json says who made the call and when');
    assert.equal(taste.verdict, 'looks_right', `the recorded taste call says it looks wrong: ${taste.note ?? ''}`);
  });
});
