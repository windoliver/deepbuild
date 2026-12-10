import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import {
  YOU, installChecked, isEmpty, openWorld, resourcePackage, rssMiB, settledHoldings, tempDir, turnedOn,
  type Holdings, type World,
} from './helpers.ts';

const AC_TEARDOWN = '#4479.3b2f387b';
const AC_PLANTED = '#4479.c0c5255a';
const CYCLES = 20;
const RSS_GROWTH_MIB = 64;

interface Side {
  id: string;
  on(): Promise<void>;
  off(): Promise<void>;
}
async function loadedHoldings(w: World, side: Side, runs: Set<string>): Promise<{ held: Holdings; address: string | null }> {
  await side.on();
  const { address, run } = await turnedOn(w, side.id);
  if (run) runs.add(run);
  const current = new Set(run ? [run] : []);
  const held = await settledHoldings(w, side.id, current, address, (h) => h.leases > 0 && h.processes > 0 && h.route.startsWith('200'));
  return { held, address };
}

async function cycle(w: World, side: Side): Promise<{ failures: string[]; growth: number; first: Holdings }> {
  const runs = new Set<string>();
  const failures: string[] = [];
  let first: Holdings | undefined;
  let baseline = 0;
  for (let n = 1; n <= CYCLES; n++) {
    const { held, address } = await loadedHoldings(w, side, runs);
    if (!first) first = held;
    else if (JSON.stringify(held) !== JSON.stringify(first)) failures.push(`cycle ${n} loaded again reads ${JSON.stringify(held)}, not the first load's ${JSON.stringify(first)}`);
    await side.off();
    const left = await settledHoldings(w, side.id, runs, address, isEmpty);
    if (!isEmpty(left)) failures.push(`cycle ${n} left for ${side.id}: ${JSON.stringify(left)}`);
    if (n === 1) baseline = rssMiB();
  }
  return { failures, growth: rssMiB() - baseline, first: first! };
}

function expectFirstLoadHoldsEveryKind(first: Holdings, id: string): void {
  expect(first.route, `${id}'s route answered while it was on`).toMatch(/^200 pong /);
  expect(first.schedules.length, `${id}'s schedule was live while it was loaded: ${JSON.stringify(first)}`).toBe(1);
  expect(first.views.length, `${id}'s view was shown while it was loaded: ${JSON.stringify(first)}`).toBe(1);
  expect(first.leases, `${id} held its lease while it was loaded: ${JSON.stringify(first)}`).toBe(1);
  expect(first.processes, `${id}'s sandbox process ran while it was loaded: ${JSON.stringify(first)}`).toBeGreaterThan(0);
}

function disableSide(w: World, id: string, from: string): Side {
  let pkg: Awaited<ReturnType<typeof installChecked>> | undefined;
  return {
    id,
    on: async () => {
      pkg ??= await installChecked(w.host, from);
      const load = await w.host.load(pkg);
      if (load.status !== 'loaded') throw Error(`${id} didn't load again: ${JSON.stringify(load)}`);
    },
    off: () => w.host.disable(id),
  };
}

async function projectSide(w: World, id: string): Promise<Side> {
  const folder = tempDir('project');
  mkdirSync(join(folder, '.deepbuild'));
  writeFileSync(join(folder, '.deepbuild/packs.json'), JSON.stringify({ packs: ['packs/res'] }));
  await resourcePackage(id, join(folder, 'packs/res'));
  await w.trust.answer(YOU, folder, true);
  return {
    id,
    on: async () => {
      const entered = await w.host.enterProject(folder);
      if (!entered.trusted) throw Error(`BLOCKED: setup: the project ${folder} read untrusted after you trusted it`);
    },
    off: () => w.host.leaveProject(folder),
  };
}

it(`${AC_TEARDOWN} after each of 20 disable(id) calls no route, schedule, view, lease or process remains for the package, each load again reads as the first, and RSS grows under ${RSS_GROWTH_MIB} MiB from cycle 1 to cycle 20`, async () => {
  const w = await openWorld();
  const id = 'acme/res';
  const side = disableSide(w, id, await resourcePackage(id));
  const { failures, growth, first } = await cycle(w, side);
  expectFirstLoadHoldsEveryKind(first, id);
  expect(failures, failures.join('\n')).toEqual([]);
  expect(growth, `RSS grew ${growth.toFixed(1)} MiB from cycle 1 to cycle ${CYCLES}`).toBeLessThan(RSS_GROWTH_MIB);
}, 900_000);

it(`${AC_TEARDOWN} after each of 20 leaveProject(folder) calls no route, schedule, view, lease or process remains for the project's pack, each enterProject again reads as the first, and RSS grows under ${RSS_GROWTH_MIB} MiB from cycle 1 to cycle 20`, async () => {
  const w = await openWorld();
  const id = 'acme/pack';
  const { failures, growth, first } = await cycle(w, await projectSide(w, id));
  expectFirstLoadHoldsEveryKind(first, id);
  expect(failures, failures.join('\n')).toEqual([]);
  expect(growth, `RSS grew ${growth.toFixed(1)} MiB from cycle 1 to cycle ${CYCLES}`).toBeLessThan(RSS_GROWTH_MIB);
}, 900_000);

it(`${AC_PLANTED} the 20-cycle teardown, alternating disable(id) of one package and leaveProject(folder) of another, reads no route, timer or lease left behind by either`, async () => {
  const w = await openWorld();
  const installed = disableSide(w, 'acme/solo', await resourcePackage('acme/solo'));
  const pack = await projectSide(w, 'acme/packed');
  const both: Side = {
    id: 'both',
    on: async () => { await installed.on(); await pack.on(); },
    off: async () => { await installed.off(); await pack.off(); },
  };
  const runs = { solo: new Set<string>(), packed: new Set<string>() };
  const addresses: Record<string, string | null> = {};
  const failures: string[] = [];
  for (let n = 1; n <= CYCLES; n++) {
    await both.on();
    for (const [key, side] of [['solo', installed], ['packed', pack]] as const) {
      const { address, run } = await turnedOn(w, side.id);
      addresses[key] = address;
      if (run) runs[key].add(run);
    }
    await both.off();
    for (const [key, side] of [['solo', installed], ['packed', pack]] as const) {
      const left = await settledHoldings(w, side.id, runs[key], addresses[key]!, isEmpty);
      const kept = [left.route !== 'refused' ? `route ${left.route}` : '', left.schedules.length ? `timers ${left.schedules.join(', ')}` : '', left.leases ? `${left.leases} lease(s)` : '', left.processes ? `${left.processes} process(es)` : ''].filter(Boolean);
      if (kept.length) failures.push(`cycle ${n}: ${side.id} left ${kept.join('; ')}`);
    }
  }
  expect(failures, failures.join('\n')).toEqual([]);
}, 900_000);
