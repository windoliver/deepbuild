import { describe, it } from 'vitest';
import { AC, FAILURES, IGNORES_FAILED, SET, TIMEOUT, cleanFilm, failedBuffer, failsNaming, none, useShow, useTemp } from './helpers.ts';

const show = useShow([SET]);
const temp = useTemp();

describe('an export one of whose frames had a failed native command buffer', () => {
  it.each([
    ['memory', 'in the first draw or its hash, read back through memory'],
    ['texture', 'in the first draw or its hash, with the frame kept on the GPU'],
    ['h264', "in export.fidelity's second draw or its hash"],
  ] as const)(`${AC[2]} (%s) a command buffer that failed %s stops the export with gpu_failed, naming the frame and the buffer, with no file, and the next clean export equals the clean control`, (route, _where) => {
    const clean = cleanFilm(route, show.bin(SET), temp());
    none(FAILURES[route].flatMap((failure) => failedBuffer(failure, show.bin(SET), temp(), clean)), `the exports (${route}) with a failed command buffer`);
  }, TIMEOUT);

  it(`${AC[2]} a planted export that ignores the record of failed command buffers fails the check on every route, naming the frame`, () => {
    for (const route of ['memory', 'texture', 'h264'] as const) {
      const clean = cleanFilm(route, show.bin(SET), temp());
      for (const failure of FAILURES[route]) {
        failsNaming(failedBuffer(failure, show.bin(SET), temp(), clean, IGNORES_FAILED), new RegExp(`not gpu_failed naming frame ${failure.frame} `), `${IGNORES_FAILED} (${route}, the ${failure.pass} ${failure.at})`);
      }
    }
  }, TIMEOUT);
});
