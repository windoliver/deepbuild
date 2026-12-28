import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { CANVAS, FULL_HD, REPO, TAG, designLinksLane, movingFixture, plantLine, requireMetal, runView3d, treeCopy, useBuilds, useOut, velocityBytesPerPixel, velocityLines } from './helpers.mjs';

const builds = useBuilds();
const out = useOut();
const tree = treeCopy();
const PLANTED_BYTES = 12;

function namesLine(lines, number) {
  return lines.filter((l) => l.includes(`${CANVAS}:${number} `) || l.endsWith(`${CANVAS}:${number}`));
}

describe(`${TAG[4]} the design names the velocity target's size the code makes`, () => {
  it(`${TAG[4]} the design's cost line and its target-inputs line name the bytes a pixel the device reports for the velocity target, and the design links lane finds nothing on either line`, () => {
    requireMetal();
    const found = velocityLines(readFileSync(join(REPO, CANVAS), 'utf8'));
    const dir = out();
    const f = movingFixture(dir);
    const frames = runView3d(builds.change(), dir, { call: 'view3d', doc: f.doc, look: f.look, size: FULL_HD, fps: f.fps, from: f.frame, frames: 1, capture: [f.frame], targets: ['final'] });
    const made = velocityBytesPerPixel(frames.find((x) => x.frame === f.frame), FULL_HD);
    console.log(`${TAG[4]} the code makes ${made} B a pixel; ${CANVAS}:${found.cost.number} names ${found.cost.bytes} B, ${CANVAS}:${found.inputs.number} names ${found.inputs.bytes} B`);
    assert.equal(found.cost.bytes, made, `${CANVAS}:${found.cost.number}, Motion blur: velocity's cost line, names the ${made} B a pixel the code makes`);
    assert.equal(found.inputs.bytes, made, `${CANVAS}:${found.inputs.number}, the target-inputs cost line, names the ${made} B a pixel the code makes`);
    const lane = designLinksLane(tree());
    assert.deepEqual([...namesLine(lane.lines, found.cost.number), ...namesLine(lane.lines, found.inputs.number)], [], 'the design links lane finds nothing on either velocity line');
  });

  for (const which of ['cost', 'inputs']) {
    it(`${TAG[4]} planted ${which}_line_names_${PLANTED_BYTES}_bytes: a ${which === 'cost' ? 'cost' : 'target-inputs'} line that names ${PLANTED_BYTES} B a pixel fails the design links lane, naming the line`, () => {
      const path = join(tree(), CANVAS);
      const shipped = readFileSync(path, 'utf8');
      try {
        writeFileSync(path, plantLine(shipped, which, PLANTED_BYTES));
        const number = velocityLines(readFileSync(path, 'utf8'))[which].number;
        const lane = designLinksLane(tree());
        const named = namesLine(lane.lines, number);
        console.log(`${TAG[4]} ${which}_line_names_${PLANTED_BYTES}_bytes: exit ${lane.status}; ${named.join(' | ') || lane.lines.slice(0, 3).join(' | ')}`);
        assert.equal(lane.status, 1, 'the design links lane fails');
        assert.ok(lane.lines.some((l) => l.startsWith('FAIL')), 'the lane says FAIL');
        assert.ok(named.length > 0, `a finding names ${CANVAS}:${number}`);
      } finally {
        writeFileSync(path, shipped);
      }
    });
  }
});
