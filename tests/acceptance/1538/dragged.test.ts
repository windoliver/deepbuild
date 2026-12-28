import { expect, it } from 'vitest';
import { dragFailures, ID, MIN, PLANT, useCleanup } from './helpers.ts';

useCleanup();

it(`AC2 ${ID.dragged} on the crowded bar, a real Cmd-drag, ⌘Q and a second launch leave the item at the dragged place with its count read from the pixels there, and its stored position as the drag left it`, async () => {
  expect(await dragFailures(null)).toEqual([]);
}, 30 * MIN);

it(`AC2 ${ID.dragged} the planted app that stores its own position at every launch (${PLANT.storesPosition}) fails, naming the place it went instead`, async () => {
  const failures = (await dragFailures(PLANT.storesPosition)).join('\n');
  expect(failures).toMatch(/the app stored its own position 0 under NSStatusItem Preferred Position Item-0 at (its first launch|launch), where .*; the item went to (x [\d.]+–|no frame)/);
  expect(failures).not.toMatch(/before the drag|after quitting and launching again: /);
}, 30 * MIN);
