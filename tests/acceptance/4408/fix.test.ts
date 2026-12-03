import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  AC1, AC2, AC3, AC4, BASE, HOOK_ITEM, HUB_ITEM, MINUTE, REPO,
  actionLines, agentFiles, blocked, deep, doctorItemsIn, doctorJson, failing, fixListsIn, itemOf, judgeCleanExit, jsonValues, makeHome,
  ourHookEntriesPresent, removeOurHookEntries, said, schemaProblems, setUp, snapshot, stopHub, tearDown,
  type Item, type Run,
} from './helpers.ts';

const h = makeHome();
let baselineFailing: string[] = [];
let repaired: { fix: Run; after: Run; afterItems: Item[] } | undefined;
let healthy: { fix: Run; items: Item[] } | undefined;

beforeAll(() => {
  setUp(h);
  const { items } = doctorJson(h);
  if (itemOf(items, HOOK_ITEM)?.level !== 'ok' || itemOf(items, HUB_ITEM)?.level !== 'ok') blocked(`right after deep setup the hook and hub items read ${said([itemOf(items, HOOK_ITEM), itemOf(items, HUB_ITEM)])}`);
  baselineFailing = failing(items);
}, 6 * MINUTE);

afterAll(() => tearDown(h));

describe('deep doctor --fix', () => {
  it(`${AC1} with the hook entry removed and the hub stopped, doctor exits 1, then --fix restores the hook entry, starts the hub and reports each action`, () => {
    removeOurHookEntries(h);
    stopHub(h);
    const before = doctorJson(h);
    expect(itemOf(before.items, HOOK_ITEM), 'the removed hook entry fails the hook item').toMatchObject({ level: 'fail' });
    expect(itemOf(before.items, HUB_ITEM), 'the stopped hub fails the hub item').toMatchObject({ level: 'fail' });
    const plainBefore = deep(h, 'doctor');
    expect(plainBefore.status, 'deep doctor on the broken home').toBe(1);

    const fix = deep(h, 'doctor', '--fix');
    expect(ourHookEntriesPresent(h), `--fix put DeepBuild's hook entries back in ${h.settings}; it printed ${said(fix.stdout + fix.stderr)}`).toBe(true);
    const after = deep(h, 'doctor');
    const afterItems = doctorJson(h).items;
    expect(itemOf(afterItems, HOOK_ITEM), 'the hook item after --fix').toMatchObject({ level: 'ok' });
    expect(itemOf(afterItems, HUB_ITEM), 'the hub answers after --fix').toMatchObject({ level: 'ok' });

    const actions = actionLines(fix, plainBefore, after);
    expect(actions.filter((l) => /hook/i.test(l)), `--fix reports restoring the hook entry, beyond the items doctor prints; its own lines: ${said(actions)}`).not.toEqual([]);
    expect(actions.filter((l) => /hub/i.test(l)), `--fix reports starting the hub, beyond the items doctor prints; its own lines: ${said(actions)}`).not.toEqual([]);
    repaired = { fix, after, afterItems };
  }, 10 * MINUTE);

  it(`${AC1} deep doctor --fix exits 0 on the repaired home and a later deep doctor exits 0`, () => {
    if (!repaired) blocked('the repair test above did not reach a repaired home');
    judgeCleanExit('deep doctor --fix', repaired!.fix.status, repaired!.afterItems, baselineFailing);
    judgeCleanExit('the deep doctor after --fix', repaired!.after.status, repaired!.afterItems, baselineFailing);
  }, MINUTE);

  it(`${AC3} deep doctor --fix --json emits valid JSON listing the fixes attempted and the post-fix doctor.item@1 items`, () => {
    removeOurHookEntries(h);
    expect(itemOf(doctorJson(h).items, HOOK_ITEM), 'the removed hook entry fails the hook item').toMatchObject({ level: 'fail' });
    const run = deep(h, 'doctor', '--fix', '--json');
    let values: unknown[] = [];
    expect(() => { values = jsonValues(run.stdout); }, `stdout is JSON as a whole or line by line: ${said(run.stdout)}`).not.toThrow();
    const fixes = fixListsIn(values);
    expect(fixes.filter((f) => /hook/i.test(JSON.stringify(f))), `a list of fixes attempted names the hook repair: ${said(values)}`).not.toEqual([]);
    const items = doctorItemsIn(values);
    expect(items.length, `the output carries doctor.item@1 items: ${said(values)}`).toBeGreaterThan(0);
    for (const i of items) expect(schemaProblems(i), `${i.item} is a doctor.item@1`).toBeUndefined();
    expect(items.filter((i) => i.item === HOOK_ITEM).map((i) => i.level), 'the post-fix hook item reads ok').toContain('ok');
    expect(ourHookEntriesPresent(h), '--fix --json repaired the hook entry too').toBe(true);
  }, 6 * MINUTE);

  it(`${AC3} deep doctor --fix on an already-healthy home makes zero writes to the agent settings and DeepBuild's setup files`, () => {
    const pre = doctorJson(h).items;
    if (itemOf(pre, HOOK_ITEM)?.level !== 'ok' || itemOf(pre, HUB_ITEM)?.level !== 'ok') blocked(`the home is not healthy before the run: ${said([itemOf(pre, HOOK_ITEM), itemOf(pre, HUB_ITEM)])}`);
    const files = agentFiles(h);
    const before = snapshot(files);
    const fix = deep(h, 'doctor', '--fix');
    expect(agentFiles(h), 'no file added or removed').toEqual(files);
    expect(snapshot(files), 'every file keeps its bytes and its modified time').toEqual(before);
    healthy = { fix, items: doctorJson(h).items };
  }, 6 * MINUTE);

  it(`${AC3} deep doctor --fix on an already-healthy home exits 0`, () => {
    if (!healthy) blocked('the zero-writes test above did not run --fix on a healthy home');
    judgeCleanExit('deep doctor --fix on a healthy home', healthy!.fix.status, healthy!.items, baselineFailing);
  }, MINUTE);

  it(`${AC2} deep doctor --fix leaves an agent settings file holding invalid JSON byte-for-byte untouched, says why it could not repair it and exits 1`, () => {
    const broken = '{ "hooks": { "PreToolUse": [ { "hooks": [ ,, ] } ], "theme": "dark"\n';
    writeFileSync(h.settings, broken);
    const fix = deep(h, 'doctor', '--fix');
    expect(readFileSync(h.settings, 'utf8'), 'the unparseable settings file keeps its bytes').toBe(broken);
    const out = `${fix.stdout}\n${fix.stderr}`;
    const why = out.split('\n').filter((l) => l.includes(h.settings) && /json|pars/i.test(l));
    expect(why, `--fix names the file and that it isn't valid JSON: ${said(out, 1500)}`).not.toEqual([]);
    expect(fix.status, 'the hook item it could not repair still fails').toBe(1);
  }, 6 * MINUTE);

  it(`${AC4} the existing doctor tests are unchanged from the base commit`, () => {
    const listed = spawnSync('git', ['-C', REPO, 'grep', '-l', '-e', 'doctor', BASE, '--', 'packages/hub/test', 'packages/cli/test'], { encoding: 'utf8' });
    if (listed.status !== 0) blocked(`git grep at ${BASE} exited ${listed.status}: ${listed.stderr}`);
    const files = listed.stdout.split('\n').filter(Boolean).map((l) => l.slice(BASE.length + 1));
    expect(files.length, 'doctor tests exist at the base commit').toBeGreaterThan(0);
    const diff = spawnSync('git', ['-C', REPO, 'diff', '--name-only', BASE, '--', ...files], { encoding: 'utf8' });
    expect(diff.status, diff.stderr).toBe(0);
    expect(diff.stdout.split('\n').filter(Boolean), 'doctor tests changed since the base commit').toEqual([]);
  }, MINUTE);
});
