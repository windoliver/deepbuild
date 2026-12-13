import { describe, expect, it } from 'vitest';
import { ABOUT, TIMEOUT, WEB_RUNNER, blocked, inChrome, logicBin, obj, onHost, onLinux, prebuild, show, str } from '../190/helpers.ts';
import { AC } from '../1805/helpers.ts';
import { AGENTS } from './stamped.ts';
import {
  ID, STEPS, firstStepOutOfAgentOrder, firstStepThatDiffers, herdBake, herdPiece, herdPlan, herdRunOf, hostMisses, restoreMisses, stampsOf, straightBake,
} from './runs.ts';

prebuild(() => { logicBin(); });

const SMALL = [`${ID}.ticked`, `${ID}.ret`];

describe(`${AC[3]} 64 agents on one 40-node tree hash the same restored and on every host`, () => {
  it(`${AC[3]} on this machine, 3,600 steps restored from each checkpoint and run on give the straight run's full-state and step hashes`, () => {
    const [reply] = onHost([herdBake(herdPiece('tree'), SMALL)]);
    const run = herdRunOf(reply, 'the herd on this machine', false);
    expect(run.bake.steps[0]!.arrays[`${ID}.ret`], 'bt_init accepts the 40-node tree for 64 agents').toEqual([0]);
    const short = run.bake.steps.filter((s) => s.arrays[`${ID}.ticked`]?.[0] !== AGENTS).map((s) => s.step);
    expect(short.slice(0, 5), `bt_step ticks all ${AGENTS} agents at every step`).toEqual([]);
    expect(restoreMisses(run), 'every restore equals the straight run from its checkpoint on').toEqual([]);
  }, TIMEOUT);

  it(`${AC[3]} Linux x86_64 and headless Chrome give this machine's full-state and step hashes, straight and restored from each checkpoint`, async () => {
    const p = herdPiece('tree');
    const here = onHost([ABOUT, herdBake(p, SMALL), WEB_RUNNER, herdPlan(p)]);
    const mine = herdRunOf(here[1], 'the herd on this machine', false);
    expect(restoreMisses(mine), 'this machine\'s restores equal its straight run').toEqual([]);

    expect(here[3]!['ok'], `web_plan gives the herd's request: ${show(here[3])}`).toBe(true);
    const chrome = await inChrome(str(here[2]!['source'], 'web_runner.source'), [here[3]!['request']!]);
    expect(chrome.userAgent, 'the page ran in headless Chrome').toMatch(/HeadlessChrome|Chrome/);
    const web = herdRunOf(obj(chrome.replies[0], 'the herd in Chrome'), 'the herd in headless Chrome', true);
    expect(hostMisses(mine, web, 'headless Chrome'), 'headless Chrome hashes as this machine does').toEqual([]);

    const there = onLinux([ABOUT, herdBake(p, SMALL)]);
    expect(there[0]!['os'], 'the container\'s deep-logic runs on Linux').toBe('linux');
    expect(there[0]!['arch'], 'the container\'s deep-logic runs on x86_64').toBe('x86_64');
    const linux = herdRunOf(there[1], 'the herd on Linux x86_64', false);
    expect(hostMisses(mine, linux, 'Linux x86_64'), 'Linux x86_64 hashes as this machine does').toEqual([]);

    if (here[0]!['os'] !== 'macos' || here[0]!['arch'] !== 'aarch64') blocked(`the criterion's macOS arm64 host hasn't run: this machine is ${String(here[0]!['os'])}/${String(here[0]!['arch'])}`);
  }, TIMEOUT);

  it(`${AC[3]} a planted library that visits agents in hash-map order fails, naming the first step that differs`, () => {
    const [right, planted] = onHost([straightBake(herdPiece('tree')), straightBake(herdPiece('order'))]);
    const reference = herdRunOf(right, 'the herd with behave.tree', false);
    const twin = herdRunOf(planted, 'the herd with bt_hash_order', false);
    expect(firstStepOutOfAgentOrder(stampsOf(reference.bake)), 'behave.tree ticks each agent once a step in agent ID order').toBeNull();

    const differs = firstStepThatDiffers(reference.straight.steps, twin.straight.steps);
    const verdict = differs === null ? 'PASS' : `FAIL: bt_hash_order first differs from agent ID order at step ${differs}`;
    expect(verdict, 'bt_hash_order fails against the straight run in agent ID order').toMatch(/^FAIL: bt_hash_order first differs from agent ID order at step \d+$/);
    expect(differs, 'the step it names is the first whose tick order is not agent ID order').toBe(firstStepOutOfAgentOrder(stampsOf(twin.bake)));
    const after = reference.straight.checkpoints.find((l) => Number(l.split(' ')[0]) > differs!);
    expect(twin.straight.checkpoints.includes(after!), `its full-state hash differs at the first checkpoint after step ${String(differs)}`).toBe(false);
    expect(STEPS, 'both ran 3,600 steps').toBe(twin.straight.steps.length);
  }, TIMEOUT);
});
