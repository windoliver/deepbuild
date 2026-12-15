import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COUNTED_FRAMES, FEW_SLOTS, SWARM_SLOTS, buildProbe, countFrames, expectedWatchedSlotHeights, growthWithSlots, watchedSlotHeights,
} from './helpers.mjs';

test('#4759.af460316 over 30 frames of canvas-game-state\'s swarm after warm-up, a fed instancer\'s frame makes no allocation that grows with the slot count while it still draws every slot where the logic puts it', (t) => {
  const built = buildProbe();
  assert.equal(built.refused, undefined, built.refused);
  const many = countFrames(built.binary, SWARM_SLOTS);
  const few = countFrames(built.binary, FEW_SLOTS);
  assert.equal(many.refused, undefined, `scene3d refused the ${SWARM_SLOTS}-slot swarm: ${JSON.stringify(many)}`);
  assert.equal(few.refused, undefined, `scene3d refused the ${FEW_SLOTS}-slot swarm: ${JSON.stringify(few)}`);
  assert.equal(many.frames.length, COUNTED_FRAMES);
  assert.equal(few.frames.length, COUNTED_FRAMES);
  assert.deepEqual(many.drawn.map((d) => d.fed), Array(COUNTED_FRAMES).fill(SWARM_SLOTS), 'each counted frame lays out all 100,000 slots');
  assert.deepEqual(few.drawn.map((d) => d.fed), Array(COUNTED_FRAMES).fill(FEW_SLOTS), 'each counted frame lays out all 10,000 slots');
  assert.deepEqual(watchedSlotHeights(many), expectedWatchedSlotHeights(), 'slot 5000 is drawn where each step\'s logic puts it, rewritten as it moves');
  const growth = growthWithSlots(many, few);
  t.diagnostic(JSON.stringify({ many: many.frames, few: few.frames }));
  const grown = growth.filter((g) => g.extraBytes >= g.extraSlots || g.extraLargest >= g.extraSlots).map(({ frame, extraBytes, extraLargest }) => ({ frame, extraBytes, extraLargest }));
  assert.deepEqual(grown, [], `a frame at ${SWARM_SLOTS} slots allocates a byte or more per extra slot than the same frame at ${FEW_SLOTS}, in all or in its largest block`);
});
