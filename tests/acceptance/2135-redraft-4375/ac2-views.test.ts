import { describe, expect, it } from 'vitest';
import { App, appBinary, ocr, reads, sees, settled, supportBinaries, t26, useCleanup } from '../1454/helpers.ts';
import { AC2, foldersHolding, installPack, MINUTE, openAddress, panelsOf, setupFinished, VIEW, writePack } from './helpers.ts';

useCleanup();

describe('#2135 AC2 two installed packages with a view of one name each keep their own panel in the app', () => {
  it(`AC2 ${AC2} two installed packages that each register a view status with different main.js: when the app loads installed views, two folders exist under app/panels/ and each package's page mounts its own script`, async () => {
    const [binary] = await Promise.all([appBinary(), supportBinaries()]);
    const { home } = t26.makeHome();
    const hub = await t26.startHub(home);
    setupFinished(home);
    const packs = [writePack('test/status-a', 'status-a', 'Status of package A'), writePack('test/status-b', 'status-b', 'Status of package B')];
    expect(packs[0]!.script, 'set-up: the two packages\' main.js differ').not.toBe(packs[1]!.script);
    for (const pack of packs) expect(await installPack(home, pack), `${pack.id} installs`).toBe('');

    const app = await App.launch({ home, binary });
    try {
      const panels = panelsOf(home);
      const folders = await settled(async () => {
        const held = foldersHolding(panels, packs);
        return packs.filter((pack) => held[pack.id]!.length !== 1).map((pack) => `${pack.id}'s main.js is in ${held[pack.id]!.length} folders under app/panels/, not 1: ${JSON.stringify(held)}`);
      }, 3 * MINUTE);
      expect(folders, `the folders under app/panels/ holding each package's own main.js; app log: ${app.err().slice(-600)}`).toEqual([]);

      for (const [pack, other] of [[packs[0]!, packs[1]!], [packs[1]!, packs[0]!]] as const) {
        const address = `page/${pack.page}/now`;
        const opened = await openAddress(home, address);
        expect(opened, `deep open ${address} opens ${pack.id}'s page of view ${VIEW}; app log: ${app.err().slice(-600)}`).toEqual({ code: 0, said: `opened ${address}` });
        const shown = await settled(async () => {
          const lines = await ocr(await app.capture(pack.page));
          return [
            ...(reads(lines, `${pack.text} page`) ? [] : [`the window lacks "${pack.text} page", which ${pack.id}'s own main.js draws on its page: it reads ${sees(lines)}`]),
            ...(reads(lines, `${other.text} page`) ? [`the window draws "${other.text} page", ${other.id}'s script, for ${pack.id}'s page`] : []),
          ];
        }, 30_000);
        expect(shown, `${pack.id}'s page mounts its own script`).toEqual([]);
      }
    } finally {
      await app.stop();
      await t26.stopHub(hub);
    }
  }, 75 * MINUTE);
});
