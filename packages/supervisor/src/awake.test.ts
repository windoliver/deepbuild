import { execFileSync } from 'node:child_process';
import { afterEach, expect, test } from 'vitest';
import { Awake } from './awake.js';

const awake = new Awake();
afterEach(() => awake.stop());

const caffeinates = (): string[] => execFileSync('/bin/ps', ['-axo', 'pid=,ppid=,args='], { encoding: 'utf8' }).split('\n')
  .filter((line) => line.endsWith(`caffeinate -i -w ${process.pid}`));

test.skipIf(process.platform !== 'darwin')('two runs and a check share one caffeinate, however often each says it still holds, until the last lets go', () => {
  for (const holder of ['ask:one', 'ask:two', 'run:check', 'ask:one', 'ask:two']) awake.hold(holder);
  expect(caffeinates()).toHaveLength(1);
  awake.end('ask:one');
  awake.end('ask:one');
  awake.end('run:check');
  expect(awake.held).toBe(true);
  awake.end('ask:two');
  expect(awake.held).toBe(false);
});
