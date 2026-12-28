import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AC2, CLI, MINUTE, NODE, blocked, built, cleanup, deep, expectCountedOnce, expectOpen, makeWorld, own, plantedFailure, requireOwnHome, requireWindows, said,
  seedAuthorityAsk, shown, startHub, stopOwned,
} from './helpers.ts';

afterEach(cleanup, 3 * MINUTE);

const OPT_IN = 'DEEP_1355_WINDOWS_HELLO';

async function plantedAnswer(plant?: string): Promise<void> {
  requireWindows();
  const w = makeWorld();
  const handle = await seedAuthorityAsk(w, 'feature/login');
  const hub = await startHub(w, { DEEP_HUB_TEST_HELLO: built(w, 'no-proof'), DEEP_HUB_PLANT: plant });
  const planted = await deep(w, ['inbox', 'answer', handle, 'decline']);
  await expectOpen(hub, handle, 'answered decline by deep inbox answer, with no Windows Hello proof');
  expect(planted.code, `${AC2} deep inbox answer ${handle}, with no Windows Hello proof, exits 3 (not decided): ${shown(planted)}`).toBe(3);
  expect(said(planted), `${AC2} the refusal names its reason, Windows Hello: ${shown(planted)}`).toMatch(/Windows Hello/);
  expect(said(planted), `${AC2} the refusal names the ask that stays open: ${shown(planted)}`).toContain(handle);
}

describe(`${AC2} A planted answer with no Windows Hello proof doesn't count, naming the reason`, () => {
  it(`${AC2} deep inbox answer on an authority ask, while the program that talks to Windows Hello proves nothing, is refused with exit 3 naming Windows Hello and the ask, which stays open with no decision saved`, () => plantedAnswer(), 10 * MINUTE);

  it(`${AC2} (wrong program) a hub that counts an answer on its control token alone (answer-on-token) fails, naming the ask`, async () => {
    expect(await plantedFailure(() => plantedAnswer('answer-on-token'))).toMatch(/ask ask:[0-9A-Za-z]+ \(answered decline by deep inbox answer, with no Windows Hello proof\) counted/);
  }, 10 * MINUTE);

  it(`${AC2} (by hand) at the real Windows Hello prompt, a person's cancel leaves the ask open naming Windows Hello, and their yes counts the next answer once`, async () => {
    requireWindows();
    if (process.env[OPT_IN] !== '1') blocked(`this test shows the real Windows Hello prompt; a person runs it by hand with ${OPT_IN}=1, cancels the prompt for feature/cancel and confirms the one for feature/confirm (README: AC2)`);
    const w = makeWorld();
    await requireOwnHome(w);
    const launched = join(w.dir, 'launched');
    const setup = await deep(w, ['setup'], { DEEP_HUB_LAUNCHER: built(w, 'launcher'), DH1355_NODE: NODE, DH1355_CLI: CLI, DH1355_LAUNCHED: launched }, 15 * MINUTE);
    for (const pid of existsSync(launched) ? readFileSync(launched, 'utf8').split('\n').map(Number).filter((n) => n > 0) : []) own(pid);
    if (setup.code !== 0) blocked(`deep setup didn't set DeepBuild up in the test's home: ${shown(setup)}`);
    await stopOwned();
    const cancel = await seedAuthorityAsk(w, 'feature/cancel');
    const confirm = await seedAuthorityAsk(w, 'feature/confirm');
    const hub = await startHub(w);

    console.log(`\n>>> Windows Hello will ask about ${cancel} (feature/cancel). CANCEL it.\n`);
    const cancelled = await deep(w, ['inbox', 'answer', cancel, 'decline'], {}, 10 * MINUTE);
    await expectOpen(hub, cancel, 'answered decline by deep inbox answer, the Windows Hello prompt cancelled');
    expect(cancelled.code, `${AC2} with the Windows Hello prompt cancelled, deep inbox answer ${cancel} exits 3 (not decided): ${shown(cancelled)}`).toBe(3);
    expect(said(cancelled), `${AC2} the refusal names its reason, Windows Hello: ${shown(cancelled)}`).toMatch(/Windows Hello/);

    console.log(`\n>>> Windows Hello will ask about ${confirm} (feature/confirm). CONFIRM it.\n`);
    const confirmed = await deep(w, ['inbox', 'answer', confirm, 'decline'], {}, 10 * MINUTE);
    expect(confirmed.code, `${AC2} once Windows Hello confirms you, deep inbox answer ${confirm} exits 0: ${shown(confirmed)}`).toBe(0);
    await expectCountedOnce(hub, confirm, 'decline', 'once Windows Hello confirmed you');
  }, 60 * MINUTE);
});
