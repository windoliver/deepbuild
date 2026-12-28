import { describe, expect, it } from 'vitest';
import { ABOUT, TIMEOUT, WEB_RUNNER, bakeCall, bakeOf, blocked, inChrome, logicBin, obj, onHost, onLinux, prebuild, show, str, webPlanCall } from '../190/helpers.ts';
import { AC, INTERFACE, navlib } from './helpers.ts';
import { blocksLevel, roomsLevel, type Level } from './levels.ts';
import { foundAt, pairsItem, pairsPiece, type Found } from './runs.ts';

prebuild(() => { logicBin(); });

const routes = (f: Found[]): string[] => f.map((x, i) => `pair ${i}: ${x.count} ${x.cost} [${x.nodes.join(' ')}]`);

async function onHosts(lv: Level): Promise<void> {
  const p = pairsItem({ graph: lv.graph, pairs: lv.pairs, module: INTERFACE, kinds: lv.kinds });
  const n = navlib();
  const piece = pairsPiece(p, [n.ref], [], n.assets);
  const here = onHost([ABOUT, bakeCall(piece, p.steps), WEB_RUNNER, webPlanCall(piece, p.steps)]);
  const mine = routes(foundAt(bakeOf(here[1]!, `${lv.name} on this machine`), p.n));

  expect(here[3]!['ok'], `web_plan gave the piece's request: ${show(here[3])}`).toBe(true);
  const chrome = await inChrome(str(here[2]!['source'], 'web_runner.source'), [here[3]!['request']!]);
  expect(chrome.userAgent, 'the page ran in headless Chrome').toMatch(/HeadlessChrome|Chrome/);
  const web = routes(foundAt(bakeOf(obj(chrome.replies[0], `${lv.name} in Chrome`), `${lv.name} in headless Chrome`, true), p.n));
  expect(web, `${lv.name}: headless Chrome gives every pair the same node list and cost`).toEqual(mine);

  const there = onLinux([ABOUT, bakeCall(piece, p.steps)]);
  expect(there[0]!['os'], 'the container\'s deep-logic runs on Linux').toBe('linux');
  const linux = routes(foundAt(bakeOf(there[1]!, `${lv.name} on Linux x86_64`), p.n));
  expect(linux, `${lv.name}: Linux x86_64 gives every pair the same node list and cost`).toEqual(mine);

  if (here[0]!['os'] !== 'macos' || here[0]!['arch'] !== 'aarch64') blocked(`the criterion's macOS arm64 host hasn't run: this machine is ${String(here[0]!['os'])}/${String(here[0]!['arch'])}`);
}

describe(`${AC[1]} path's node lists are the same on macOS arm64, Linux x86_64 and in headless Chrome`, () => {
  it(`${AC[1]} on #183's 12 × 12 m level, every pair's node list and cost on this Mac equal headless Chrome's and Linux x86_64's`, async () => {
    await onHosts(await roomsLevel());
  }, TIMEOUT);

  it(`${AC[1]} on the three-block level, every pair's node list and cost on this Mac equal headless Chrome's and Linux x86_64's`, async () => {
    await onHosts(await blocksLevel());
  }, TIMEOUT);
});
