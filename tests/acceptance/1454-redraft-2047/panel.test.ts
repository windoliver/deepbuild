import { describe, it } from 'vitest';
import { blocked, sessionWorld, useCleanup } from '../1454/helpers.ts';
import {
  AC3, drawnInTheApp, faintPackage, holds, install, launch, ledgerPackage, loadedFailures, MINUTES, refusedInstallFailures, refusedInTheApp, uncovered,
} from './helpers.ts';

useCleanup();

describe('#1454.a94aca43 installed panels in the real app', () => {
  it('#1454.a94aca43 a panel installed by deep install draws in the real app, started with no flag', async () => {
    const { home } = await sessionWorld();
    const installed = loadedFailures('a panel that passes its kit', await install(home, ledgerPackage()));
    const app = await launch(home);
    try {
      const failures = [...installed, ...(await drawnInTheApp(app, 'panel'))];
      await uncovered(app);
      holds(AC3, failures);
    } finally {
      await app.stop();
    }
  }, 15 * MINUTES);

  it('#1454.a94aca43 a panel that fails its kit doesn\'t load in the real app, and deep install and the window name the kit', async () => {
    const { home } = await sessionWorld();
    const beside = loadedFailures('the panel that passes its kit', await install(home, ledgerPackage()));
    if (beside.length) blocked(`the panel beside the refused one didn't install, so ⌘K can't show which panels loaded: ${beside.join('; ')}`);
    const refused = refusedInstallFailures(await install(home, faintPackage()));
    const app = await launch(home);
    try {
      const failures = [...refused, ...(await refusedInTheApp(app, 'refused'))];
      await uncovered(app);
      holds(AC3, failures);
    } finally {
      await app.stop();
    }
  }, 15 * MINUTES);
});
