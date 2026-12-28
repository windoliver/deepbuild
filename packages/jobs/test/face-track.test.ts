import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { openAsks } from '@deepbuild/asks';
import { openExtensionHost, openTrust, packageDigest } from '@deepbuild/extension-host';
import { openRecord } from '@deepbuild/record';
import { openSupervisor } from '@deepbuild/supervisor';
import register from '../face-track/index.ts';

const FOLDER = join(import.meta.dirname, '..', 'face-track');
const dir = mkdtempSync(join(tmpdir(), 'deep-face-track-'));
const closers: (() => Promise<unknown>)[] = [];
afterAll(async () => {
  for (const close of closers.reverse()) await close().catch(() => undefined);
  rmSync(dir, { recursive: true, force: true });
});

interface Result { outcome: string; testsRun: number; failures: { message: string }[] }
type Runner = (spec: Record<string, unknown>) => Promise<Result>;
const sha256 = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

async function registered(): Promise<{ checks: Map<string, Runner>; jobs: Map<string, unknown> }> {
  const checks = new Map<string, Runner>();
  const jobs = new Map<string, unknown>();
  await register({ registerCheck: (type: string, runner: Runner) => checks.set(type, runner), registerJob: (kind: string, job: unknown) => jobs.set(kind, job) });
  return { checks, jobs };
}

describe('face.track as registered', () => {
  const asset = Buffer.from('a clip');
  const clipRecord = { kind: 'face.track', model: 'm@1.0.0', weights: sha256('w'), asset_sha256: sha256(asset), rate: [24, 1], open: [0, 0.5], found: [true, false] };
  const spec = (r: unknown): Record<string, unknown> => ({ runner: 'm@1.0.0', outputs: { track: Buffer.from(JSON.stringify(r)).toString('base64') }, job: { params: {}, inputs: { asset: asset.toString('base64') } } });

  it('declares one input, one output, its record check and a fixture that only shows a tool answers', async () => {
    const { jobs } = await registered();
    expect(jobs.get('face.track')).toMatchObject({ schema: { inputs: { asset: {} } }, outputs: { track: { media: 'application/json' } }, key: ['tool', 'params', 'inputs'], output_checks: ['face.track_record'], qualification: { fixtures: [{ inputs: { asset: '' }, expect: {} }] } });
  });

  it('holds a record to its kind, the model that ran, the input\'s hash and two columns of one length', async () => {
    const check = (await registered()).checks.get('face.track_record')!;
    expect(await check(spec(clipRecord))).toMatchObject({ outcome: 'passed', testsRun: 1 });
    const wrong: [string, unknown][] = [
      ['kind', { ...clipRecord, kind: 'bake.words' }], ['model', { ...clipRecord, model: 'm@2.0.0' }], ['asset_sha256', { ...clipRecord, asset_sha256: sha256('another clip') }],
      ['weights', { ...clipRecord, weights: 'w' }], ['rate', { ...clipRecord, rate: [0, 1] }], ['one length', { ...clipRecord, found: [true] }], ['0 to 1', { ...clipRecord, open: [0, 1.5] }],
    ];
    for (const [what, r] of wrong) {
      const refused = await check(spec(r));
      expect(refused.outcome, what).toBe('failed');
      expect(refused.failures[0]!.message, what).toMatch(new RegExp(`^face\\.track_record: .*${what}`));
    }
  });

  it('installs as a release package the extension host holds face.track for, with its record check and no tool', async () => {
    const manifest = JSON.parse(readFileSync(join(FOLDER, 'deepbuild.json'), 'utf8')) as { id: string; version: string; digest: string };
    expect(manifest.digest).toBe(packageDigest(FOLDER));
    const home = join(dir, 'deepbuild');
    mkdirSync(home, { recursive: true });
    const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
    const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
    const supervisor = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
    const trust = await openTrust({ record, now: Date.now });
    const host = await openExtensionHost({ record, asks, supervisor, trust, home, release: [{ id: manifest.id, version: manifest.version, digest: manifest.digest }], now: Date.now } as never);
    closers.push(() => record.close(), () => supervisor.close(), () => host.close());
    await host.ready();
    const installed = await host.install({ from: FOLDER, builtBy: null });
    expect(await host.check(installed)).toMatchObject({ passed: true, reasons: [] });
    expect(await host.load(installed)).toMatchObject({ status: 'loaded', place: 'hub' });
    expect(host.jobs()).toMatchObject([{ kind: 'face.track', plugin: 'deepbuild/face-track', descriptor: { output_checks: ['face.track_record'] }, tools: [] }]);
    const held = await host.runCheck('face.track_record', spec(clipRecord) as never, { checkout: dir, deadline: 60_000 });
    expect(held).toMatchObject({ outcome: 'passed', testsRun: 1 });
  }, 120_000);
});
