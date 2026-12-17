import { beforeAll, expect, it } from 'vitest';
import { useCleanup } from '../1462/helpers.ts';
import { binaries, CHANGED, fresh, naming, openWorld, QUIET_MS, rewriteCode, SHOWS_MS, settledAfter, STRAY, STRAY_KIND, watch, type Notice } from './world.ts';

useCleanup();

const TEAM = 'acme/team-notes';
const REPLACED = 'acme/notes';
const STRAYING = 'acme/ledger';

let appBin = '';
beforeAll(async () => { appBin = await binaries(); }, 1_200_000); // deadline: a cold cargo build of deep-app and deep-hook

const shown = (all: readonly Notice[]): string => JSON.stringify(all.map((n) => `${n.id}: ${n.words}`));

it('#5943.79305862 with the app open, a session starting in a trusted project whose pack replaces an installed package you haven\'t approved shows one notice naming the pack, what it replaces and the deep install command', async () => {
  const w = await openWorld(appBin, { installed: [REPLACED], pack: { id: TEAM, manifest: { replaces: [REPLACED] } } });
  try {
    const before = await watch(w.app, () => true, 0);
    await w.start();
    const all = await settledAfter(w.app, TEAM);
    const ofPack = naming(all, TEAM);
    const command = `deep install ${w.pack}`;
    expect({
      noticesNamingThePack: ofPack.length,
      namesWhatItReplaces: ofPack.some((n) => n.words.includes(REPLACED)),
      namesTheCommand: ofPack.some((n) => n.words.includes(command)),
    }, `${QUIET_MS} ms or more after the session's start the window's notices are ${shown(all)} (before it: ${shown(before)}); wanted one naming ${TEAM}, ${REPLACED} and "${command}". The hub's log ends: ${w.hubLog()}`).toEqual({ noticesNamingThePack: 1, namesWhatItReplaces: true, namesTheCommand: true });
  } finally {
    await w.close();
  }
}, 600_000); // deadline: a hub, deep install and the app's launch, then the notice's own bound

it('#5943.77011e49 a second session in the same project with the pack\'s bytes unchanged shows no second notice, and a pack whose bytes changed and is refused again shows one', async () => {
  const w = await openWorld(appBin, { installed: [REPLACED], pack: { id: TEAM, manifest: { replaces: [REPLACED] } } });
  try {
    const seen = new Set<string>();
    const first = await w.start();
    const atFirst = await settledAfter(w.app, TEAM, seen);
    const firstNew = fresh(seen, atFirst, TEAM);
    for (const n of naming(atFirst, TEAM)) seen.add(n.id);
    await w.end(first);

    const second = await w.start();
    const atSecond = await watch(w.app, (now) => fresh(seen, now, TEAM).length > 0, QUIET_MS);
    const secondNew = fresh(seen, atSecond, TEAM);
    for (const n of naming(atSecond, TEAM)) seen.add(n.id);
    await w.end(second);

    rewriteCode(w.pack, CHANGED);
    await w.start();
    const atChanged = await settledAfter(w.app, TEAM, seen);
    const changedNew = fresh(seen, atChanged, TEAM);

    expect({
      firstSession: firstNew.length,
      secondSessionSameBytes: secondNew.length,
      thirdSessionChangedBytes: changedNew.length,
    }, `new notices naming ${TEAM}: first session ${shown(firstNew)}; second session, same bytes ${shown(secondNew)}; third session, changed bytes ${shown(changedNew)} (the window then: ${shown(atChanged)}). The hub's log ends: ${w.hubLog()}`).toEqual({ firstSession: 1, secondSessionSameBytes: 0, thirdSessionChangedBytes: 1 });
  } finally {
    await w.close();
  }
}, 900_000); // deadline: a hub, deep install and the app's launch, then three sessions' bounds

it('#5943.7d1ed1f8 a session starting in a trusted project whose pack fails conformance shows the same notice, with its own reason', async () => {
  const w = await openWorld(appBin, { pack: { id: STRAYING, code: STRAY } });
  try {
    await w.start();
    const all = await settledAfter(w.app, STRAYING);
    const ofPack = naming(all, STRAYING);
    expect({
      noticesNamingThePack: ofPack.length,
      givesItsReason: ofPack.some((n) => n.words.includes(STRAY_KIND)),
    }, `within ${SHOWS_MS} ms of the session's start the window's notices are ${shown(all)}; wanted one naming ${STRAYING} with its conformance reason, the undeclared check kind ${STRAY_KIND}. The hub's log ends: ${w.hubLog()}`).toEqual({ noticesNamingThePack: 1, givesItsReason: true });
  } finally {
    await w.close();
  }
}, 600_000); // deadline: a hub and the app's launch, then the notice's own bound
