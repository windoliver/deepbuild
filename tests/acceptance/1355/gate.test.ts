import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { AC4, FIXTURES, HOUR, MINUTE, NODE, REPO, blocked, cleanup, makeWorld, parsed, plantedFailure, requireWindows, run, shown, tilde } from './helpers.ts';

afterAll(cleanup, 5 * MINUTE);

const CORPUS = 'packages/conformance/fixtures/gate';
const KIT = 'packages/conformance/dist/bin.js';
const MACS = 'docs/evidence/1355/gate-verdicts-darwin.json';
const RECORDER = 'tests/acceptance/1355/fixtures/gate-verdicts.mjs';

interface Recorded { platform: string; fixture: string; verdicts: Record<string, string>; unplayed: Record<string, string> }
interface Case { id: string; claim: { expected: string | string[] }; twin: { expected: string | string[] } }

function plays(only?: readonly string[]): [string, string[]][] {
  const cases = (JSON.parse(readFileSync(join(REPO, CORPUS, 'manifest.json'), 'utf8')) as { cases: Case[] }).cases;
  return cases.filter((c) => !only || only.includes(c.id)).flatMap((c) => (['claim', 'twin'] as const).map((which): [string, string[]] => [`${c.id} ${which}`, [c[which].expected].flat()]));
}
const fixedByTheFixture = (only?: readonly string[]): Map<string, string> => new Map(plays(only).flatMap(([play, expected]): [string, string][] => (expected.length === 1 ? [[play, expected[0]!]] : [])));

async function recorded(ids: readonly string[], plant?: string): Promise<Recorded> {
  requireWindows();
  if (!existsSync(join(REPO, KIT))) blocked(`${KIT} is missing; run npm run build --workspaces first`);
  const w = makeWorld();
  const kit = await run(NODE, [join(FIXTURES, 'gate-verdicts.mjs'), ...ids], { env: { ...w.env, DEEP_HUB_PLANT: plant }, cwd: REPO, ms: 3 * HOUR });
  const record = parsed(kit.stdout.trim().split('\n').at(-1) ?? '');
  if (!record || typeof record.verdicts !== 'object' || typeof record.unplayed !== 'object') return blocked(`the kit gate@1 gave nothing to read here (${RECORDER}): ${shown(kit)}`);
  return record as unknown as Recorded;
}
let whole: Promise<Recorded> | undefined;
const onWindows = (): Promise<Recorded> => (whole ??= recorded([]));

function compared(on: Recorded, macs: Map<string, string>): void {
  const differ = [...macs].filter(([play, verdict]) => on.verdicts[play] !== undefined && on.verdicts[play] !== verdict).map(([play, verdict]) => `${play}: Windows ${on.verdicts[play]}, the Mac ${verdict}`);
  expect(differ.length, `${AC4} the gate's verdict on Windows differs from the Mac's on ${differ.length} of ${macs.size} plays of ${CORPUS}: ${differ.join('; ')}`).toBe(0);
  const unplayed = [...macs.keys()].filter((play) => on.verdicts[play] === undefined);
  if (unplayed.length) blocked(`the gate gave no verdict on Windows for ${unplayed.length} of ${macs.size} plays of ${CORPUS}, so nothing matches the Mac's there; the first: ${tilde(on.unplayed[unplayed[0]!] ?? unplayed[0]!).split('\n')[0]}`);
}

function recordedOnTheMac(): Recorded {
  if (!existsSync(join(REPO, MACS))) blocked(`no Mac's verdicts on this fixture are recorded: ${MACS} is missing, and the fixture itself allows more than one verdict on ${plays().length - fixedByTheFixture().size} plays. On the reference Mac, on this fixture, run node ${RECORDER} and keep the line it prints as that file (README: AC4)`);
  const mac = (parsed(readFileSync(join(REPO, MACS), 'utf8')) ?? {}) as unknown as Recorded;
  if (!String(mac.platform).startsWith('darwin')) blocked(`${MACS} was recorded on ${String(mac.platform)}: only a Mac's run gives the Mac's verdicts`);
  const missing = plays().map(([play]) => play).filter((play) => typeof mac.verdicts?.[play] !== 'string');
  if (missing.length) blocked(`${MACS} holds no verdict for ${missing.length} plays of ${CORPUS}, the first ${missing[0]}`);
  return mac;
}

describe(`${AC4} The gate's verdicts on one fixture match the Mac's, case by case`, () => {
  it(`${AC4} on the kit gate@1's corpus, each play whose verdict the fixture fixes, a claim's or its clean twin's, gets that verdict from the gate on Windows, as it does on the Mac`, async () => {
    compared(await onWindows(), fixedByTheFixture());
  }, 4 * HOUR);

  it(`${AC4} on the same corpus, every play's verdict on Windows is the one the reference Mac recorded for it, the plays the fixture leaves open included`, async () => {
    requireWindows();
    const mac = recordedOnTheMac();
    const on = await onWindows();
    if (mac.fixture !== on.fixture) blocked(`${MACS} was recorded on another fixture: its tree of ${CORPUS} is ${mac.fixture}, and this checkout's is ${on.fixture}`);
    compared(on, new Map(plays().map(([play]) => [play, mac.verdicts[play]!])));
  }, 4 * HOUR);

  it(`${AC4} (wrong program) a gate that judges each claim the opposite way (judges-claims-wrongly) fails, naming the case and both verdicts`, async () => {
    expect(await plantedFailure(async () => compared(await recorded(['seeded-bug'], 'judges-claims-wrongly'), fixedByTheFixture(['seeded-bug'])))).toMatch(/seeded-bug claim: Windows PASS, the Mac FAIL/);
  }, HOUR);
});
