import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { World as PoolWorld, fifoOf, type WorldOptions } from '../1016/helpers.ts';
import type { Line } from '../18/mapping/helpers.ts';

export class NormalPressureWorld extends PoolWorld {
  readonly pressureFile = join(this.dir, 'memory-pressure');
  constructor(o: WorldOptions) {
    super(o);
    writeFileSync(this.pressureFile, 'normal\n');
  }
  override env(extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
    return super.env({ DEEP_TEST_MEMORY_PRESSURE_FILE: this.pressureFile, ...extra });
  }
}

export function pipeGiven(m: Line | undefined, what: string, said: string): string {
  expect(m, `${what} never started its command, which reports what it was given; deep lease said: ${said.slice(-600)}`).toBeDefined();
  const make = fifoOf(m!.makeflags);
  const cargo = fifoOf(m!.cargo_makeflags);
  expect(make && cargo && make === cargo, `${what} must receive a jobserver as \`--jobserver-auth=fifo:<path>\` in both MAKEFLAGS and CARGO_MAKEFLAGS: MAKEFLAGS ${JSON.stringify(m!.makeflags ?? null)}, CARGO_MAKEFLAGS ${JSON.stringify(m!.cargo_makeflags ?? null)}`).toBe(true);
  return make!;
}

export function eachBuildHasItsOwnPipe(pool: string, given: Record<string, string>): void {
  for (const [who, pipe] of Object.entries(given)) {
    expect(pipe, `each build gets a make jobserver of its own (#4578): ${who} was given the pool's pipe ${pool} itself`).not.toBe(pool);
  }
  const pipes = Object.values(given);
  expect(new Set(pipes).size, `each build gets a make jobserver of its own (#4578): ${Object.entries(given).map(([who, pipe]) => `${who} was given ${pipe}`).join(', ')}`).toBe(pipes.length);
}
