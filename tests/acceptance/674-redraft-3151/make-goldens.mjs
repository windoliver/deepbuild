import { writeFileSync } from 'node:fs';
import { assets, document, renders } from './images.mjs';
import { buildDeepShow, snapshotThroughRenderBack } from './render-back.mjs';

buildDeepShow();
for (const { golden, size } of renders) {
  const { reply, png } = snapshotThroughRenderBack(document, size, assets);
  if (reply.outcome !== 'presented') throw Error(`render-back drew no snapshot at ${size}: ${JSON.stringify(reply)}`);
  writeFileSync(new URL(`./goldens/${golden}`, import.meta.url), png);
  console.log(`${golden}: ${reply.snapshots[0].sha256}`);
}
