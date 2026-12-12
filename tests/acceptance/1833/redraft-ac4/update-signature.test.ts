import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { AC, assessment, blocked, cleanup, developerId, finderEnv, onMac, release, run, shown, signature, tempDir, unpackApp } from '../helpers.ts';

afterAll(cleanup);

const PLANT = 'updater-resigns-ad-hoc';
const FEATURE = `plant-${PLANT}`;
const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
const TARGET = join(REPO, 'target', 'redraft-1833-ac4');
const binary = (app: string) => join(app, 'Contents', 'MacOS', 'deep-app');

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

async function plantedUpdater(): Promise<string> {
  const args = ['cargo', 'build', '--locked', '-q', '-p', 'deep-app', '--bin', 'deep-app', '--features', FEATURE];
  const inherited = Object.fromEntries(Object.entries(process.env).flatMap(([key, value]) => (value === undefined ? [] : [[key, value] as [string, string]])));
  const built = await run('sh', [join(REPO, 'scripts', 'lease'), ...args], {
    cwd: REPO,
    env: { ...inherited, PATH: `/opt/homebrew/opt/rustup/bin:${process.env.PATH ?? '/usr/bin:/bin'}`, CARGO_TARGET_DIR: TARGET, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' },
    timeoutMs: 2_400_000,
  });
  if (built.code !== 0) {
    const missing = /does not contain (?:this|these) features?/.test(built.stderr) ? `; crates/deep-app/Cargo.toml has no feature ${FEATURE}` : '';
    blocked(`the planted updater can't be built: scripts/lease ${args.join(' ')} with CARGO_TARGET_DIR=target/redraft-1833-ac4${missing}: ${shown(built)}`);
  }
  return join(TARGET, 'debug', 'deep-app');
}

describe(`${AC[4]} after an update the app is still the release's signed app`, () => {
  it(`${AC[4]} (wrong program) an updater that re-signs the new app ad hoc (DEEP_APP_PLANT=${PLANT}) fails, naming the designated requirement (redraft ac4)`, async () => {
    onMac();
    const next = release();
    const previous = release('DEEP_1833_PREVIOUS_RELEASE');
    const id = developerId();
    const want = releaseSignature(unpackApp(next.download), id);
    const planted = await plantedUpdater();
    const app = unpackApp(previous.download);
    rmSync(binary(app));
    copyFileSync(planted, binary(app));
    const home = join(tempDir('dh1833u-'), 'h');
    mkdirSync(home);
    const ran = await run(binary(app), ['--update-from', next.folder], { env: finderEnv(home, { DEEP_APP_PLANT: PLANT }), timeoutMs: 600_000 });
    if (ran.code !== 0) expect.fail(`${AC[4]} the installed ${previous.version} app, its deep-app the checkout's build with ${FEATURE}, must update itself to ${next.version} from ${next.folder}: ${shown(ran)}`);
    const found = differences(app, want);
    expect(found.some((d) => d.includes('designated requirement')), `the planted updater must fail on the designated requirement: ${JSON.stringify(found)}`).toBe(true);
  }, 3_600_000);
});
