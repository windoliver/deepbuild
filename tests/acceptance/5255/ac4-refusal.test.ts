import { describe, it } from 'vitest';
import { AC, TIMEOUT, checkAll, flatHdrVideo, none, skyAcceptedFailures, transferRefusalFailures, useBinary, useTemp, type Hdr } from './helpers.ts';

const deepShow = useBinary('deep-show');
const temp = useTemp('5255-ac4');

describe(`${AC[4]} unsupported_transfer lifted for a sky@1 background only`, () => {
  for (const hdr of ['pq', 'hlg'] as Hdr[]) {
    it(`${AC[4]} a ${hdr} video checks as a sky@1 background and stays refused unsupported_transfer as a strip, as image@1 frames and as a mark.point@1 set`, () => {
      const dir = temp();
      const checked = checkAll(deepShow(), dir, flatHdrVideo(dir, hdr), hdr);
      none([
        ...skyAcceptedFailures(checked.sky, hdr),
        ...transferRefusalFailures(checked.points, ['points'], hdr, `the ${hdr} point set`),
        ...transferRefusalFailures(checked.film, ['strip', 'picture'], hdr, `the ${hdr} strip and image@1 frames`),
      ], `the ${hdr} video at check`);
    }, TIMEOUT);
  }
});
