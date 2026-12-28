import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { AC, assessment, cleanup, inconclusive, developerId, finderEnv, onMac, release, run, shown, signature, tempDir, unpackApp } from './helpers.ts';

afterAll(cleanup);

const PLANT = 'updater-resigns-ad-hoc';
const binary = (app: string) => join(app, 'Contents', 'MacOS', 'deep-app');

async function grant(app: string, home: string): Promise<string> {
  const r = await run(binary(app), ['--notification-grant'], { env: finderEnv(home), timeoutMs: 60_000 });
  const line = r.stdout.trim().split('\n').at(-1) ?? '';
  const authorization = /^\{.*\}$/.test(line) ? (JSON.parse(line) as { authorization?: unknown }).authorization : undefined;
  if (typeof authorization === 'string') return authorization;
  return expect.fail(`deep-app --notification-grant must print one JSON line {"authorization": ...}: ${shown(r)}`);
}

function releaseSignature(app: string, id: string): { requirement: string; source: string; origin: string } {
  const s = signature(app);
  const a = assessment(app);
  if (!s.verified || s.authorities[0] !== id) expect.fail(`the release's own app must be signed with ${id}: codesign says ${s.adhoc ? 'ad hoc' : JSON.stringify(s.authorities[0] ?? s.verifyText)}`);
  if (!a.accepted || a.source !== 'Notarized Developer ID') expect.fail(`the release's own app must be notarized and accepted by spctl: ${a.text}`);
  return { requirement: s.requirement, source: a.source, origin: a.origin };
}

function differences(updated: string, want: { requirement: string; source: string; origin: string }): string[] {
  const s = signature(updated);
  const a = assessment(updated);
  const out: string[] = [];
  if (s.requirement !== want.requirement) out.push(`the updated app's designated requirement ${JSON.stringify(s.requirement)} is not the release's ${JSON.stringify(want.requirement)}`);
  if (!a.accepted || a.source !== want.source || a.origin !== want.origin) out.push(`the platform's assessment of the updated app (${a.text}) is not the release's (source=${want.source}, origin=${want.origin})`);
  return out;
}

async function update(plant?: string): Promise<{ app: string; home: string; want: { requirement: string; source: string; origin: string } }> {
  onMac();
  const next = release();
  const previous = release('DEEP_1833_PREVIOUS_RELEASE');
  const id = developerId();
  const want = releaseSignature(unpackApp(next.download), id);
  const app = unpackApp(previous.download);
  const home = join(tempDir('dh1833u-'), 'h');
  const ran = await run(binary(app), ['--update-from', next.folder], { env: finderEnv(home, plant ? { DEEP_APP_PLANT: plant } : {}), timeoutMs: 600_000 });
  if (ran.code !== 0) expect.fail(`${AC[4]} the installed ${previous.version} app must update itself to ${next.version} from ${next.folder}: ${shown(ran)}`);
  return { app, home, want };
}

describe(`${AC[4]} after an update the app is still the release's signed app`, () => {
  it(`${AC[4]} the previous release's app, updated to this one, has the release's designated requirement and spctl assessment, and a notification grant made before the update still holds`, async () => {
    onMac();
    const previous = release('DEEP_1833_PREVIOUS_RELEASE');
    const before = unpackApp(previous.download);
    const home = join(tempDir('dh1833g-'), 'h');
    const granted = await grant(before, home);
    if (granted !== 'authorized') inconclusive(`no notification grant was made before the update: the ${previous.version} app's notifications read ${granted}; a person allows them once, then this runs again`);
    const { app, home: updatedHome, want } = await update();
    expect(differences(app, want), `${AC[4]} the updated app must be the release's signed app`).toEqual([]);
    expect(await grant(app, updatedHome), `${AC[4]} the notification grant made before the update must still hold`).toBe('authorized');
  }, 1_200_000);

  it(`${AC[4]} (wrong program) an updater that re-signs the new app ad hoc (DEEP_APP_PLANT=${PLANT}) fails, naming the designated requirement`, async () => {
    const { app, want } = await update(PLANT);
    const found = differences(app, want);
    expect(found.some((d) => d.includes('designated requirement')), `the planted updater must fail on the designated requirement: ${JSON.stringify(found)}`).toBe(true);
  }, 1_200_000);
});
