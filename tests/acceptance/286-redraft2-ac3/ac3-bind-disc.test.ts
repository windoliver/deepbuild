import { describe, it } from 'vitest';
import {
  AC3, PLAIN_LOOK, TIMEOUT, failsNaming, framesOf, none, requireMetal, runGpu, useBin, useDir, writeAsset, writeJson, type JsonObject,
} from './helpers.ts';
import {
  ARM_BONES, ARM_SKINNED, CENTRE_VERTEX, DISC_COLOR, FLAT_SIZE, PLAIN_COLOR, armCall, armGlb, discOperator, elbowGaps, flatArmDoc, uncoveredVertices,
} from './forearm.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();

function bentArm(painted: JsonObject | null, planted?: string): { out: string; frames: Map<number, JsonObject> } {
  const out = dir();
  const asset = writeAsset(out, armGlb);
  const doc = writeJson(out, 'arm', flatArmDoc(asset.sha, painted));
  const drawing: JsonObject = painted ? { capture: 'every', targets: ['linear'], evaluate: [...ARM_BONES, ARM_SKINNED] } : { evaluate: ARM_BONES };
  const [reply] = runGpu(gpu(), out, [armCall(doc, asset, { look: PLAIN_LOOK, size: FLAT_SIZE, ...drawing })], planted);
  return { out, frames: framesOf(reply!, planted ?? 'the bending arm') };
}
function discFailures(planted?: string): string[] {
  const { out, frames } = bentArm(discOperator(DISC_COLOR, PLAIN_COLOR), planted);
  return [...elbowGaps(frames), ...uncoveredVertices(out, frames)];
}

describe(`${AC3} a disc painted from bind_position stays on the forearm's skin`, () => {
  it(`${AC3} the fixture's elbow, with no operator, stands at 0°, 45° and 90° at the 0, 1 and 2 s the disc is read at`, () => {
    requireMetal();
    none(elbowGaps(bentArm(null).frames), 'the elbow of the arm with no operator');
  }, TIMEOUT);

  it(`${AC3} a pixel graph that paints a disc where bind_position lies within 2 cm of a point on the forearm covers the same forearm vertices with the elbow at 0°, 45° and 90°, and the twin that reads the posed position moves the disc off them, naming the vertex and the angle`, () => {
    requireMetal();
    none(discFailures(), 'the disc on the bending forearm');
    failsNaming(discFailures('disc_posed_position'), [`elbow 45°: forearm vertex ${CENTRE_VERTEX},`, `elbow 90°: forearm vertex ${CENTRE_VERTEX},`], '--planted disc_posed_position');
  }, TIMEOUT);
});
