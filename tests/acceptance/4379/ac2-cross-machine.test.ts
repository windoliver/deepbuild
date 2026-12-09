import { describe, expect, it } from 'vitest';
import { ARCH, CONTAINER_TIMEOUT, LINUX_X86, ask, hostTriple, matchFailures, none, onLane, prebuild, referenceMac, scratch, stepForStepFailures } from '../2012/helpers.ts';
import { on } from '../524/helpers.ts';
import {
  CRITERIA, GOLDEN_STEPS, PLANTS, SEEK_PLAY, SEEK_TO, VBD_SOLVER, goldenWorlds, hashList, obj, onLanePlanted, plantedMacBin, seekAgainstGolden, show,
  stillBanner, windBanner, type JsonObject, type Plant, type World,
} from './helpers.ts';

const ID = CRITERIA[2];
prebuild();

const golden = (w: World, track: JsonObject[], store: string): JsonObject => ({ call: 'golden', ...on(w), track, steps: GOLDEN_STEPS, store, verify_on: [LINUX_X86] });
const verify = (g: JsonObject, w: World, track: JsonObject[]): JsonObject => ({ call: 'golden_verify', golden: g, ...on(w), track, steps: GOLDEN_STEPS });
const bakeInto = (w: World, track: JsonObject[], store: string): JsonObject => ({ call: 'bake', ...on(w), track, steps: GOLDEN_STEPS, store });
const seek = (w: World, track: JsonObject[], store: string): JsonObject => ({ call: 'seek', ...on(w), track, steps: GOLDEN_STEPS, store, to: SEEK_TO, play: SEEK_PLAY });

function goldenOf(reply: JsonObject | undefined, what: string): JsonObject {
  expect(reply?.['ok'], `${what} is recorded: ${show(reply)}`).toBe(true);
  const g = obj(reply!['golden'], `${what}: golden`);
  const machine = obj(g['machine'], `${what}: machine`);
  expect([machine['os'], machine['arch']], `${what} is recorded on macOS arm64`).toEqual(['macos', ARCH]);
  hashList(g['step_hashes'], `${what}: step_hashes`);
  return g;
}

function plantCaught(plant: Plant): void {
  referenceMac();
  const bin = plantedMacBin(plant);
  const worlds = goldenWorlds();
  const store = scratch(`planted-${plant}`);
  const goldens = ask(worlds.map(({ w, track }) => golden(w, track, store)), { bin, where: `--features ${PLANTS[plant]}` })
    .map((r, i) => goldenOf(r, `${worlds[i]!.name}'s golden from the planted solver`));
  const linux = onLanePlanted('linux/amd64', plant, worlds.map(({ w, track }, i) => verify(goldens[i]!, w, track)));
  const missed = linux.flatMap((run, i) => {
    const what = `${worlds[i]!.name} from the planted solver, replayed on Linux x86_64`;
    if (run['ok'] !== true) return [`${what} doesn't answer: ${show(run)}`];
    if (run['bake_key'] !== goldens[i]!['bake_key']) return [`${what} ran under bake_key ${show(run['bake_key'])}, not the golden's ${show(goldens[i]!['bake_key'])}, so the steps were never compared`];
    return run['verdict'] === 'FAIL' && stepForStepFailures(run, goldens[i]!, what).length > 0 ? [] : [`${what}: the cross-machine golden finds nothing wrong (verdict ${show(run['verdict'])})`];
  });
  none(missed, `the cross-machine golden fails each world stepped by the solver planted with ${PLANTS[plant]}`);
}

describe(`${ID} the rope bridge, wind banner and jelly goldens are bit-identical on macOS arm64 and Linux x86_64`, () => {
  it(`${ID} each golden recorded on the Mac matches on Linux x86_64 step for step, straight and seeking after a fork, on the VBD solver`, () => {
    referenceMac();
    const [runtime, still, windy] = ask([{ call: 'runtime' }, { call: 'bake', ...on(stillBanner()), steps: 120 }, { call: 'bake', ...on(windBanner()), steps: 120 }]);
    expect(String(runtime!['soft_solver']), 'runtime: soft_solver names the VBD solver of crates/deep-physics-vbd').toMatch(VBD_SOLVER);
    const calm = hashList(still!['step_hashes'], 'the banner without wind: step_hashes');
    const blown = hashList(windy!['step_hashes'], 'the banner in wind: step_hashes');
    expect(blown.some((h, k) => h !== calm[k]), 'the wind pushes the banner: its step hashes leave the windless banner\'s within 120 steps').toBe(true);

    const worlds = goldenWorlds();
    const store = scratch('goldens');
    const mac = ask(worlds.flatMap(({ w, track }) => [golden(w, track, store), bakeInto(w, track, store), seek(w, track, store)]));
    const goldens = worlds.map((x, i) => goldenOf(mac[3 * i], `${x.name}'s golden`));
    none(worlds.flatMap((x, i) => seekAgainstGolden(mac[3 * i + 2]!, goldens[i]!, `${x.name}, sought to step ${SEEK_TO} on this Mac`)), 'each seek after a fork on this Mac equals the golden');
    const here = ask(worlds.map(({ w, track }, i) => verify(goldens[i]!, w, track)));
    none(worlds.flatMap((x, i) => matchFailures(here[i]!, goldens[i]!, { target: hostTriple(), arch: ARCH, os: 'macos', machines: 'same' }, `${x.name}, replayed on this Mac`)), 'each golden replays on this Mac');

    const linux = onLane('linux/amd64', worlds.flatMap(({ w, track }, i) => [verify(goldens[i]!, w, track), bakeInto(w, track, `/tmp/seek-${i}`), seek(w, track, `/tmp/seek-${i}`)]));
    none(worlds.flatMap((x, i) => matchFailures(linux[3 * i]!, goldens[i]!, { target: LINUX_X86, arch: 'x86_64', os: 'linux', machines: 'different' }, `${x.name}, replayed on Linux x86_64`)), 'each golden recorded on macOS matches straight on Linux x86_64, step for step');
    none(worlds.flatMap((x, i) => seekAgainstGolden(linux[3 * i + 2]!, goldens[i]!, `${x.name}, sought to step ${SEEK_TO} on Linux x86_64`)), 'each seek after a fork on Linux x86_64 equals the golden recorded on macOS');
  }, CONTAINER_TIMEOUT);

  it(`${ID} (twin) a solver that iterates constraints in HashMap order fails the cross-machine golden`, () => {
    plantCaught('hashmap');
  }, CONTAINER_TIMEOUT + 3_600_000);

  it(`${ID} (twin) a solver that fuses multiply-adds where the target has FMA fails the cross-machine golden`, () => {
    plantCaught('fused');
  }, CONTAINER_TIMEOUT + 3_600_000);
});
