import { expect, test } from 'vitest';
import { at, freshField, grownCopy, install, installedFolder, listedKinds, navigateOf, openHub, registeredParams, TIMEOUT, typeOf } from './helpers.ts';

test('#5086.0fba8e28 a field the installed navigate params schema gains shows in deep_job list with its type', async () => {
  const field = freshField();
  const hub = await openHub();
  await install(hub, grownCopy(field, 'navigate'));
  const installed = await registeredParams(installedFolder(hub), 'navigate');
  expect(at(installed, field), `the installed copy's navigate schema holds ${field}`).toEqual({ type: 'integer', minimum: 0 });
  const listed = navigateOf(await listedKinds(hub)).params;
  expect(typeOf(at(listed, field)), `the listed type of navigate's gained field ${field}`).toBe('integer');
  expect(listed, 'navigate\'s listed params are its installed params schema, gained field included').toEqual(installed);
}, TIMEOUT);
