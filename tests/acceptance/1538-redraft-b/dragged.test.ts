import { expect, it } from 'vitest';
import { draggedFailures, ID, MIN, PLANT, useCleanup } from './helpers.ts';

useCleanup();

it(`AC2 ${ID.dragged} on the crowded bar, a real Cmd-drag, a quit and a second launch leave the item at the dragged place with its count read from the pixels there, and the app stores no position of its own`, async () => {
  expect(await draggedFailures(null)).toEqual([]);
}, 40 * MIN);

it(`AC2 ${ID.dragged} the planted app that stores its own position at every launch (${PLANT.storesPosition}) fails, naming the place it went instead`, async () => {
  const failures = await draggedFailures(PLANT.storesPosition);
  expect(failures.filter((f) => /^(before the drag|after quitting and launching again: )/.test(f))).toEqual([]);
  expect(failures.join('\n')).toMatch(/the app stored its own position 0 under NSStatusItem Preferred Position Item-0 at its launch, where none was stored; the item went to (x [\d.]+–[\d.]+ \(|no frame)/);
}, 40 * MIN);
