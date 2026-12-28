import { closeSync, constants, openSync, readSync, writeFileSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { World as PoolWorld, type WorldOptions } from '../1016/helpers.ts';
import { NODE } from '../18/mapping/helpers.ts';

export { entriesRepo, groups, joined, loaded, mustFail, sleep, until, type Leased } from '../1016/helpers.ts';

export const AC1 = 'AC1 #4578.c115dc36';
export const AC2 = 'AC2 #4578.37d9ed58';
export const AC3 = 'AC3 #4578.097e6ad1';
export const AC4 = 'AC4 #4578.3d8b12db';

export const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));

export interface Options extends WorldOptions { normalPressure?: boolean; hubEnv?: Record<string, string> }

export class World extends PoolWorld {
  readonly pressureFile: string | undefined;
  readonly extra: Record<string, string>;
  constructor(o: Options) {
    super({ cores: o.cores, ...(o.plant ? { plant: o.plant } : {}) });
    this.extra = o.hubEnv ?? {};
    this.pressureFile = o.normalPressure ? join(this.dir, 'memory-pressure') : undefined;
    if (this.pressureFile) {
      writeFileSync(this.pressureFile, 'normal\n');
      writeFileSync(join(this.dir, 'memory-available'), '60000\n');
    }
  }
  override env(extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
    const memory = this.pressureFile ? { DEEP_TEST_MEMORY_PRESSURE_FILE: this.pressureFile, DEEP_TEST_MEMORY_AVAILABLE_FILE: join(this.dir, 'memory-available') } : {};
    return super.env({ ...memory, ...this.extra, ...extra });
  }
  installHoldingRunner(): void {
    writeFileSync(join(this.bin, 'npm'), `#!/bin/sh\nexec '${NODE}' '${join(FIXTURES, 'holding-runner.mjs')}' "$@"\n`, { mode: 0o755 });
  }
  poolPipe(): string { return join(this.root, 'jobserver'); }
}

export function groupGone(pgid: number): boolean {
  try { process.kill(-pgid, 0); return false; } catch (error) { return (error as NodeJS.ErrnoException).code === 'ESRCH'; }
}

export function freeTokensAcross(fifos: readonly string[]): number {
  const drained: { fd: number; bytes: Buffer }[] = [];
  try {
    for (const fifo of new Set(fifos)) {
      let fd: number;
      try { fd = openSync(fifo, constants.O_RDWR | constants.O_NONBLOCK); } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue; throw error; }
      const taken: Buffer[] = [];
      for (;;) {
        const buf = Buffer.alloc(4096);
        let n = 0;
        try { n = readSync(fd, buf, 0, buf.length, null); } catch (error) { if ((error as NodeJS.ErrnoException).code === 'EAGAIN') break; throw error; }
        if (n <= 0) break;
        taken.push(buf.subarray(0, n));
      }
      drained.push({ fd, bytes: Buffer.concat(taken) });
    }
    return drained.reduce((sum, d) => sum + d.bytes.length, 0);
  } finally {
    for (const { fd, bytes } of drained) {
      if (bytes.length) writeSync(fd, bytes);
      closeSync(fd);
    }
  }
}

export function workersOf(argv: unknown, flag = '--maxWorkers'): number | undefined {
  if (!Array.isArray(argv)) return undefined;
  let n: number | undefined;
  argv.forEach((word, i) => {
    const w = String(word);
    if (w.startsWith(`${flag}=`)) n = Number(w.slice(flag.length + 1));
    else if (w === flag && argv[i + 1] !== undefined) n = Number(argv[i + 1]);
  });
  return n;
}
