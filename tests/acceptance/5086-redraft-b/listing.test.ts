import { expect, test } from 'vitest';
import { at, install, installedFolder, listedKinds, navigateOf, openHub, PLUGIN, registeredParams, TIMEOUT, typeOf } from './helpers.ts';

test('#5086.0fba8e28 deep_job list names navigate\'s links.drop.fall, tags and shapes with the types of the installed params schema', async () => {
  const hub = await openHub();
  await install(hub, PLUGIN);
  const installed = await registeredParams(installedFolder(hub), 'navigate');
  const listed = navigateOf(await listedKinds(hub)).params;
  for (const path of ['links.drop.fall', 'tags', 'shapes']) {
    expect(typeOf(at(installed, path)), `the installed navigate schema gives ${path} a type`).toBeTypeOf('string');
    expect(typeOf(at(listed, path)), `the listed type of navigate's ${path}`).toBe(typeOf(at(installed, path)));
  }
  expect(listed, 'navigate\'s listed params are its installed params schema').toEqual(installed);
}, TIMEOUT);
