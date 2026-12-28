import { expect, it } from 'vitest';
import { draggedFailures, ID, MIN, PLANT, useWorlds } from './helpers.ts';

useWorlds();

it(`AC2 ${ID.dragged} on the crowded bar, a real Cmd-drag, a quit and a second launch leave the item at the dragged place with its count read from the pixels there`, async () => {
  expect(await draggedFailures(null)).toEqual([]);
}, 40 * MIN);

it(`AC2 ${ID.dragged} the planted app that stores its own position at launch (${PLANT.storesPosition}) fails, naming the place it went instead`, async () => {
  const failures = await draggedFailures(PLANT.storesPosition);
  expect(failures).toContainEqual(expect.stringMatching(/^the app stored its own position 0 under NSStatusItem Preferred Position Item-0 at its (first|second) launch, .*; the item went to (x [\d.]+–[\d.]+ \(|no frame on the bar)/));
  expect(failures.filter((f) => /^(before the drag|after quitting and launching again)/.test(f))).toEqual([]);
}, 40 * MIN);
