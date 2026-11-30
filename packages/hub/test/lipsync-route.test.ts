import { expect, it } from 'vitest';
import type { CheckResult, CheckSpec } from '@deepbuild/conformance';
import type { KindsOptions } from '../src/checks-port.js';
import { openKinds } from '../src/kinds.js';

const unused = async (): Promise<never> => { throw Error('a lipsync.video run starts no runner job'); };
const options = (extensions: KindsOptions['extensions']): KindsOptions => ({ submit: unused, wait: unused, cancel: unused, plant: undefined, store: '', extensions } as unknown as KindsOptions);
const spec = { kind: 'lipsync.video', runner: 'deepbuild/lipsync', inputs: [], depth: 'unit', oracle: 'code', contract: null, lipsync: { doc: 'film@1', subject: 'presenter', words: ['l1'], track: { model: 'm@1.0.0', weights: '0'.repeat(64) } } } as unknown as CheckSpec;
const ctx = { checkout: '', deadline: 60_000, now: Date.now };
const of = { claim: 'claim:01', task: 'task:01', agent: 'an agent', transcript: undefined, route: null };

it('a definition reaches lipsync.video, which runs in the extension host as deepbuild/lipsync\'s, and is BLOCKED naming it while it is off', async () => {
  const asked: [string, CheckSpec][] = [];
  const passed: CheckResult = { outcome: 'passed', testsRun: 7, failures: [], evidence: ['a key'], read: [], mask: null };
  const host = { runCheck: async (kind: string, given: CheckSpec) => { asked.push([kind, given]); return passed; } };
  const loaded = await openKinds(options(() => host as never));
  expect(loaded.reaches('lipsync.video', 'definition')).toBe(true);
  expect(loaded.definitionSpec(Buffer.from(JSON.stringify(spec)))).toEqual(spec);
  expect(await loaded.run(spec, ctx, of)).toEqual(passed);
  expect(asked).toEqual([['lipsync.video', spec]]);

  const off = await (await openKinds(options(() => undefined))).run(spec, ctx, of);
  expect(off.outcome).toBe('missing');
  expect(off.failures[0]!.message).toMatch(/^BLOCKED: .*lipsync\.video.*deepbuild\/lipsync/);
});

it('the extension\'s own BLOCKED reaches the gate whole, naming the job to run, and only an unloaded extension reads as not loaded', async () => {
  const unrun = { job: 'face.track', asset: 'a'.repeat(64), model: 'm@1.0.0', weights: '0'.repeat(64) };
  const blocked = { outcome: 'missing', testsRun: 0, failures: [{ test: 'lipsync.video', file: '', line: 0, stack: null, assertion: false, message: 'BLOCKED: lipsync.track_unrun: run face.track with m@1.0.0 first' }], evidence: [], read: [], mask: null, lipsync: { unrun } } as CheckResult;
  const tracked = await openKinds(options(() => ({ runCheck: async () => blocked }) as never));
  expect(await tracked.run(spec, ctx, of)).toEqual(blocked);

  const unloaded: CheckResult = { ...blocked, failures: [{ ...blocked.failures[0]!, message: 'the check kind lipsync.video is deepbuild/lipsync\'s, which is installed but not loaded' }] };
  const off = await (await openKinds(options(() => ({ runCheck: async () => unloaded }) as never))).run(spec, ctx, of);
  expect(off.failures[0]!.message).toBe('BLOCKED: the check kind lipsync.video is the deepbuild/lipsync plug-in\'s, which isn\'t loaded');
});
