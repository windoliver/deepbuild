import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PROXY_JOB, REPO, TIMEOUT, baseReadings, codecClips, platformName, rawProxy, sha256, shown, useDeepShow, useTemp } from './helpers.ts';

const show = useDeepShow();
const temp = useTemp();

describe('#5704.3ad7f6d8 a clip that decodes whole at one size keeps the merge base\'s raw proxy bytes', () => {
  it('#5704.3ad7f6d8 every clip in crates/deep-codecs/src gives the merge base\'s raw proxy bytes from the decode worker\'s proxy job', (ctx) => {
    const bin = show();
    const dir = temp();
    const base = baseReadings();
    if (base === null) {
      const reading = Object.fromEntries(codecClips().map((clip, i) => {
        const raw = rawProxy(bin, join(REPO, clip), join(dir, `reading-${i}.proxy`), clip);
        return [clip, raw.bytes ? sha256(raw.bytes) : null];
      }));
      return ctx.skip(`INCONCLUSIVE: tests/acceptance/5704/base-proxies.json holds no merge-base reading for ${process.platform}; this run's reading, recorded there only from a run at the merge base: ${JSON.stringify({ [process.platform]: reading })}; this is not a pass`);
    }
    const judged = Object.entries(base).filter((entry): entry is [string, string] => entry[1] !== null);
    if (judged.length === 0) return ctx.skip(`INCONCLUSIVE: on ${platformName()} no clip in crates/deep-codecs/src gives raw proxy bytes at the merge base (${shown(base)}); this is not a pass`);
    const faults = judged.flatMap(([clip, want], i) => {
      if (!existsSync(join(REPO, clip))) return [`${clip}: the merge base holds this clip and this tree doesn't`];
      const raw = rawProxy(bin, join(REPO, clip), join(dir, `${i}.proxy`), clip);
      if (!raw.bytes) return [`${clip}: gives no raw proxy bytes, where the merge base's are ${want}: ${shown(raw.reply, 600)}`];
      const got = sha256(raw.bytes);
      return got === want ? [] : [`${clip}: raw proxy bytes ${got} (${raw.bytes.length} bytes, head ${raw.bytes.subarray(0, Math.max(0, raw.bytes.indexOf(10))).toString('utf8').slice(0, 300)}), the merge base's are ${want}`];
    });
    expect(faults, `every clip in crates/deep-codecs/src the merge base proxies (${judged.map(([clip]) => clip).join(', ')}) gives its raw proxy bytes, gop ${PROXY_JOB.gop} at scale ${PROXY_JOB.scale}`).toEqual([]);
  }, TIMEOUT);
});
