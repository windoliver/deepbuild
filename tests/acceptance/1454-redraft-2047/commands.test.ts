import { describe, it } from 'vitest';
import { blocked, sessionWorld, settled, useCleanup, type App } from '../1454/helpers.ts';
import {
  AC2, holds, install, launch, LEDGER, ledgerPackage, listedCommands, loadedFailures, MINUTES, openCommands, openedFailures, openEntry, see, uncovered,
} from './helpers.ts';

useCleanup();

async function opened(): Promise<App> {
  const { home } = await sessionWorld();
  const installed = loadedFailures('the package whose view adds a page and a command', await install(home, ledgerPackage()));
  if (installed.length) blocked(`no installed view can add a page or a command to ⌘K: ${installed.join('; ')}`);
  return launch(home);
}

describe('#1454.ecdbb26a ⌘K in the real app', () => {
  it('#1454.ecdbb26a ⌘K opens in the real app and lists a page and a command of an installed view, on the window\'s tree and on its pixels', async () => {
    const app = await opened();
    try {
      const failures = await listedCommands(app, 'commands');
      await uncovered(app);
      holds(AC2, failures);
    } finally {
      await app.stop();
    }
  }, 15 * MINUTES);

  it('#1454.ecdbb26a opening the page ⌘K lists fills the page with it, at the parameter its entry names, and closes ⌘K', async () => {
    const app = await opened();
    try {
      const listed = await openCommands(app, LEDGER.pageEntry);
      const pressed = listed.length ? listed : await openEntry(app, LEDGER.pageEntry);
      const failures = pressed.length ? pressed : await settled(async () => openedFailures(await see(app, 'page')), 20_000);
      await uncovered(app);
      holds(AC2, failures);
    } finally {
      await app.stop();
    }
  }, 15 * MINUTES);
});
