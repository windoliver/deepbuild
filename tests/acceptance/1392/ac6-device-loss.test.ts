import { describe, it } from 'vitest';
import { AC, TIMEOUT, arr, failsNaming, filesIn, finalOf, folder, framesOf, none, renderFinal, shown, stoppedAt, useDir, type FinalOptions, type Planted } from './helpers.ts';

const dir = useDir();
const LOST_AT = 100;
const KEPT = [98, 99];
const LEFT = [100, 101];

function lossAndRerun(planted?: Planted): string[] {
  const film: FinalOptions = {
    size: [160, 90], path: { samples: 4 }, from: KEPT[0]!, frames: KEPT.length + LEFT.length, store: folder(dir(), 'store'), ...(planted ? { planted } : {}),
  };
  const failures: string[] = [];
  const lost = renderFinal(dir(), { ...film, loseAt: LOST_AT });
  if (!stoppedAt(lost.reply).some((issue) => issue['code'] === 'device_lost' && issue['frame'] === LOST_AT)) failures.push(`no device_lost issue names frame ${LOST_AT}: ${shown(lost.reply)}`);
  for (const file of filesIn(lost.out)) failures.push(`the lost export left ${file} in its out folder`);
  const { reply } = renderFinal(dir(), film);
  const rendered = framesOf(reply, 'the rerun').map((f) => f['frame']);
  const traced = arr(finalOf(reply, 'the rerun')['traced'], 'the rerun: final.traced');
  for (const n of [...KEPT, ...LEFT]) if (!rendered.includes(n)) failures.push(`the rerun renders no frame ${n}`);
  for (const n of KEPT) if (traced.includes(n)) failures.push(`the rerun traced frame ${n} again`);
  for (const n of LEFT) if (!traced.includes(n)) failures.push(`the rerun did not trace frame ${n}`);
  return failures;
}

describe(`${AC[6]} a final that loses its device at frame 100`, () => {
  it(`${AC[6]} it leaves no file, and a rerun traces only frames from 100 on`, () => {
    none(lossAndRerun(), 'a device lost at frame 100, and the rerun');
  }, TIMEOUT);

  it(`${AC[6]} planted loss_leaves_files_and_drops_frames fails, naming the file left and each frame traced again`, () => {
    failsNaming(lossAndRerun('loss_leaves_files_and_drops_frames'), ['.png in its out folder', 'traced frame 98 again', 'traced frame 99 again'], 'a loss that cleans nothing up and keeps no frame');
  }, TIMEOUT);
});
