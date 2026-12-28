import { expect, it } from 'vitest';
import { ID, installed, listed, loaded, openTerminal, openWorld, stillRuns } from './helpers.ts';

const WAIT = 10_000;

it('#3926.d4618f73 disabled: the terminal a package opened without lives past_app is no longer among its terminals and its program is stopped', async () => {
  const { host } = await openWorld();
  const p = await installed(host);
  await loaded(host, p);
  const opened = await openTerminal(host, p);

  await host.disable(ID);

  const programRuns = await stillRuns(opened.program, WAIT);
  await loaded(host, p);
  const terminals = (await listed(host, p)).map((t) => t.terminal);
  expect({ terminals, programRuns }, `after disable(${ID}), its terminals (deep.terminal.list() once loaded again) and whether the program of ${opened.terminal} (pid ${opened.program.pid}) still runs`).toEqual({ terminals: [], programRuns: false });
}, 300_000);

it('#3926.d4618f73 unloaded: a restart unloads the package, and the terminal it opened without lives past_app is no longer among its terminals and its program is stopped', async () => {
  const { host } = await openWorld();
  const p = await installed(host);
  await loaded(host, p);
  const opened = await openTerminal(host, p);

  const again = await host.restart(ID);
  if (again.status !== 'loaded') throw Error(`${ID} didn't load again at its restart: ${again.reason}`);

  const programRuns = await stillRuns(opened.program, WAIT);
  const terminals = (await listed(host, p)).map((t) => t.terminal);
  expect({ terminals, programRuns }, `after restart(${ID}) unloaded it, its terminals (deep.terminal.list()) and whether the program of ${opened.terminal} (pid ${opened.program.pid}) still runs`).toEqual({ terminals: [], programRuns: false });
}, 300_000);
