import { describe, expect, it } from 'vitest';
import {
  ABOUT, TIMEOUT, WEB_RUNNER, bakeCall, bakeOf, blocked, inChrome, logicBin, obj, onHost, onLinux, prebuild, show, str, webPlanCall, type Bake, type JsonObject,
} from '../190/helpers.ts';
import { AC } from '../1805/helpers.ts';
import {
  AGENTS, EVERY, ITEM, STEPS, crowdPiece, firstLineApart, outOfAgentOrder, patrolCrowdTree, restoreMisses, restoresOf, sameRunLines, stampsByStep,
  stepHashes, straightCheckpoints,
} from './hosts.ts';

prebuild(() => { logicBin(); });

interface Here { about: JsonObject; bake: Bake; source: string; plan: JsonObject; request: JsonObject }
let here: Here | undefined;
function runHere(): Here {
  if (here) return here;
  const piece = crowdPiece('tree');
  const request = { ...bakeCall(piece, STEPS), restores: restoresOf() };
  const [about, baked, runner, plan] = onHost([ABOUT, request, WEB_RUNNER, { ...webPlanCall(piece, STEPS), restores: restoresOf() }]);
  here = { about: about!, bake: bakeOf(baked!, '64 agents on the 40-node tree on this machine'), source: str(runner!['source'], 'web_runner.source'), plan: plan!, request };
  return here;
}

async function unlessBlocked<T>(host: string, run: () => Promise<T> | T, blockedHosts: string[]): Promise<T | null> {
  try { return await run(); } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (message.startsWith('BLOCKED:')) { blockedHosts.push(`${host}: ${message}`); return null; }
    throw e;
  }
}

describe(`${AC[3]} 64 agents on one 40-node tree give the same full-state hashes restored from each checkpoint and on three hosts, and a library that visits agents in hash-map order fails`, () => {
  it(`${AC[3]} on this machine, 64 agents on one 40-node tree run 3,600 steps and restored from each checkpoint and run on give the straight run's full-state and step hashes`, () => {
    expect(patrolCrowdTree().nodes.length, 'the tree has 40 nodes').toBe(40);
    const { bake } = runHere();
    expect(bake.steps[0]?.arrays[`${ITEM}.ret`], 'bt_init accepts the 40-node tree for 64 agents').toEqual([0]);
    expect(bake.steps.length, 'the straight run records 3,600 steps').toBe(STEPS);
    const cps = bake.checkpoints[ITEM] ?? [];
    expect(cps.map((c) => c.step), 'the straight run checkpoints every 60 steps from step 0 to step 3,600').toEqual(Array.from({ length: STEPS / EVERY + 1 }, (_, i) => i * EVERY));
    expect(new Set(cps.map((c) => c.deep_hash)).size, 'the agents\' state changes between every two checkpoints').toBe(STEPS / EVERY + 1);
    expect(outOfAgentOrder(stampsByStep(bake)), `every step ticks the ${AGENTS} agents once each, in agent ID order`).toEqual([]);
    expect(restoreMisses(bake, 'this machine'), 'each restore gives the straight run\'s full-state hashes at its checkpoints and its step hashes').toEqual([]);
  }, TIMEOUT);

  it(`${AC[3]} Linux x86_64 and headless Chrome give this machine's full-state and step hashes, straight and restored from each checkpoint, and this machine is macOS arm64`, async () => {
    const h = runHere();
    const mine = sameRunLines(h.bake, 'this machine');
    const blockedHosts: string[] = [];

    expect(h.plan['ok'], `web_plan gives the piece's request with its restores: ${show(h.plan)}`).toBe(true);
    const chrome = await unlessBlocked('headless Chrome', () => inChrome(h.source, [h.plan['request']!]), blockedHosts);
    if (chrome) {
      expect(chrome.userAgent, 'the page ran in headless Chrome').toMatch(/HeadlessChrome|Chrome/);
      const web = bakeOf(obj(chrome.replies[0], 'the web runner\'s bake'), 'the 40-node tree in headless Chrome', true);
      expect(restoreMisses(web, 'headless Chrome'), 'in headless Chrome each restore gives the straight run\'s hashes').toEqual([]);
      expect(firstLineApart(sameRunLines(web, 'headless Chrome'), mine), 'headless Chrome gives this machine\'s checkpoints, step hashes and restores').toBeNull();
    }

    const linux = await unlessBlocked('Linux x86_64', () => onLinux([ABOUT, h.request]), blockedHosts);
    if (linux) {
      expect([linux[0]!['os'], linux[0]!['arch']], 'the container\'s deep-logic runs on Linux x86_64').toEqual(['linux', 'x86_64']);
      const there = bakeOf(linux[1]!, 'the 40-node tree on Linux x86_64');
      expect(restoreMisses(there, 'Linux x86_64'), 'on Linux x86_64 each restore gives the straight run\'s hashes').toEqual([]);
      expect(firstLineApart(sameRunLines(there, 'Linux x86_64'), mine), 'Linux x86_64 gives this machine\'s checkpoints, step hashes and restores').toBeNull();
    }

    if (h.about['os'] !== 'macos' || h.about['arch'] !== 'aarch64') blockedHosts.push(`macOS arm64: this machine is ${String(h.about['os'])}/${String(h.about['arch'])}`);
    if (blockedHosts.length) blocked(`not every host ran: ${blockedHosts.join('; ')}`);
  }, TIMEOUT);

  it(`${AC[3]} a planted library that visits agents in hash-map order fails, naming the first step that differs`, () => {
    const right = runHere().bake;
    const planted = bakeOf(onHost([bakeCall(crowdPiece('order'), STEPS)])[0]!, 'the 40-node tree on bt_hash_order');
    const misses = outOfAgentOrder(stampsByStep(planted));
    expect(misses.length, 'the comparison that passes behave.tree finds an agent ticked out of ID order').toBeGreaterThan(0);
    const first = Number(/^step (\d+):/.exec(misses[0]!)![1]);
    const rightHashes = stepHashes(right);
    const plantedHashes = stepHashes(planted);
    const firstApart = Array.from({ length: STEPS }, (_, k) => k).find((k) => rightHashes.get(k) !== plantedHashes.get(k));
    expect(firstApart, `its first step out of agent ID order is the first step whose hash differs from behave.tree's: ${misses[0]}`).toBe(first);
    const rightCps = straightCheckpoints(right);
    const apart = straightCheckpoints(planted).find((line, i) => line !== rightCps[i]);
    expect(apart, `bt_hash_order's full-state hashes part from behave.tree's at a checkpoint after step ${first}`).toBeDefined();
    expect(Number(apart!.split(' ')[0]), `the first checkpoint that differs comes after step ${first}, the first step that differs`).toBeGreaterThan(first);
  }, TIMEOUT);
});
