import { describe, it } from 'vitest';
import { AC, caught, checkExport, fails, none, numbersIn, outcomeOf, passes, planted } from './helpers.ts';
import { RIGHT_SHIN, distanceToSegment, rig } from './rig.ts';

const PLANTED_LABEL = 'the rig that weights the left hand\'s vertices 0.3 to the right shin';
const vertexOf = (line: string): number | null => {
  const m = line.match(/\b(?:body|0)\/0\/(\d+)\b/);
  return m ? Number(m[1]) : null;
};

async function weightProblems(): Promise<string[]> {
  const weights = await checkExport('packages/jobs/meshgen/check/rig.mjs', 'weights');
  const problems: string[] = [];
  const plantedRig = rig(0.3);
  const found = fails(PLANTED_LABEL, await outcomeOf(PLANTED_LABEL, problems, () => weights(plantedRig.glb, {})), problems);
  if (found.length) {
    plantedRig.handVertices.forEach((p, i) => {
      const vertex = plantedRig.handFirst + i;
      const distance = distanceToSegment(p, ...RIGHT_SHIN);
      const line = found.find((l) => vertexOf(l) === vertex);
      if (!line) problems.push(`${PLANTED_LABEL}: no failure names the left hand's vertex body/0/${vertex}: ${found.join(' | ')}`);
      else if (!line.includes('right_shin')) problems.push(`${PLANTED_LABEL}: vertex ${vertex}'s failure doesn't name the bone right_shin: ${line}`);
      else if (!numbersIn(line).some((n) => Math.abs(n - distance) <= 0.0006)) problems.push(`${PLANTED_LABEL}: vertex ${vertex}'s failure doesn't name its distance ${distance.toFixed(3)} m from the right shin: ${line}`);
    });
    const others = found.filter((l) => { const v = vertexOf(l); return v !== null && (v < plantedRig.handFirst || v >= plantedRig.handFirst + 8); });
    if (others.length) problems.push(`${PLANTED_LABEL}: vertices outside the left hand are named: ${others.join(' | ')}`);
  }
  const cleanLabel = 'the same rig without that weight';
  passes(cleanLabel, await outcomeOf(cleanLabel, problems, () => weights(rig(0).glb, {})), problems);
  return problems;
}

describe(`${AC[16]} rig.weights fails a vertex weighted to a bone far from it`, () => {
  it(`${AC[16]} a rig weighting the left hand's vertices 0.3 to the right shin fails, naming each vertex, the bone and the distance, and the same rig without that weight passes`, async () => {
    none(await weightProblems());
  });

  it(`${AC[16]} planted weights-unchecked passes the rig with the far weight and the criterion catches it`, async () => {
    caught(await planted('weights-unchecked', weightProblems), `${PLANTED_LABEL} should fail`);
  });
});
