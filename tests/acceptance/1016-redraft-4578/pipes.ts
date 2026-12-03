import { closeSync, constants, openSync, readSync, writeSync } from 'node:fs';
import { join } from 'node:path';

export const poolPipeOf = (root: string): string => join(root, 'jobserver');

export function tokensAcross(pipes: readonly string[]): number[] {
  const drained: { fd: number; bytes: Buffer }[] = [];
  try {
    return pipes.map((pipe) => {
      let fd: number;
      try { fd = openSync(pipe, constants.O_RDWR | constants.O_NONBLOCK); } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return 0; throw error; }
      const entry = { fd, bytes: Buffer.alloc(0) };
      drained.push(entry);
      const taken: Buffer[] = [];
      for (;;) {
        const buf = Buffer.alloc(4096);
        let n = 0;
        try { n = readSync(fd, buf, 0, buf.length, null); } catch (error) { if ((error as NodeJS.ErrnoException).code === 'EAGAIN') break; throw error; }
        if (n <= 0) break;
        taken.push(buf.subarray(0, n));
      }
      entry.bytes = Buffer.concat(taken);
      return entry.bytes.length;
    });
  } finally {
    for (const d of drained) {
      if (d.bytes.length) writeSync(d.fd, d.bytes);
      closeSync(d.fd);
    }
  }
}
