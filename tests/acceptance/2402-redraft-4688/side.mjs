import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { openAsks } from '@deepbuild/asks';
import { contextBoundFor } from '@deepbuild/contracts';
import { openRecord } from '@deepbuild/record';
import { openSupervisor } from '@deepbuild/supervisor';

const TAG = '@2402 ';
const HANDLERS = 4;
const DEADLINE_MS = 500;
const say = (message) => process.stdout.write(`${TAG}${JSON.stringify(message)}\n`);
const [entry, fixture, work] = process.argv.slice(2);
const { openExtensionHost, openTrust, packageDigest } = await import(pathToFileURL(entry).href);

const CODE = `export default function (deep: any): void {
  deep.on('tool.before', () => ({ context: 'tool call seen' }));
}
`;

mkdirSync(work, { recursive: true });
const record = await openRecord({ path: join(work, 'ledger.db'), now: Date.now });
const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
const supervisor = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 172_800_000 } } } });
const trust = await openTrust({ record, now: Date.now });

const made = Array.from({ length: HANDLERS }, (_, k) => {
  const folder = join(work, `pkg${k + 1}`);
  mkdirSync(folder);
  writeFileSync(join(folder, 'index.ts'), CODE);
  const manifest = { id: `bench/before${k + 1}`, version: '1.0.0', digest: '', access: { words: ['record'] }, requires: { preview: ['deep.on'] } };
  writeFileSync(join(folder, 'deepbuild.json'), JSON.stringify(manifest));
  manifest.digest = packageDigest(folder);
  writeFileSync(join(folder, 'deepbuild.json'), JSON.stringify(manifest));
  return { folder, entry: { id: manifest.id, version: manifest.version, digest: manifest.digest } };
});
const home = join(work, 'home');
mkdirSync(home);
const host = await openExtensionHost({ record, supervisor, trust, home, release: made.map((p) => p.entry), now: Date.now });
await host.ready();
for (const p of made) {
  const installed = await host.install({ from: p.folder, builtBy: null, grant: { record: ['tool.before'] } });
  const checked = await host.check(installed);
  if (!checked.passed) throw Error(`${installed.id} failed conformance: ${checked.reasons.join('; ')}`);
  const load = await host.load(installed);
  if (load.status !== 'loaded' || load.place !== 'hub') throw Error(`${installed.id} loaded ${JSON.stringify(load)}, not in the hub`);
}

const data = JSON.parse(readFileSync(fixture, 'utf8')).data;
const request = { kind: 'tool.before', data, deadline: DEADLINE_MS, bound: contextBoundFor(DEADLINE_MS) };
const first = await host.hook(request);
const seen = JSON.stringify(first.context ?? null).split('tool call seen').length - 1;
if (first.failed.length || first.aside || first.denies?.length || seen !== HANDLERS) throw Error(`the first tool.before, with ${HANDLERS} handlers that reply at once, came back as ${JSON.stringify(first)}`);
say({ ready: true, handlers: HANDLERS });

for await (const line of createInterface({ input: process.stdin })) {
  const { calls } = JSON.parse(line);
  let wrong = null;
  const t0 = performance.now();
  for (let i = 0; i < calls; i++) {
    const reply = await host.hook(request);
    if (reply.failed.length || reply.aside || reply.denies?.length) wrong ??= reply;
  }
  const ms = performance.now() - t0;
  say(wrong ? { error: `a tool.before whose ${HANDLERS} handlers all reply at once came back as ${JSON.stringify(wrong)}` } : { ms, calls });
}

await host.close();
await supervisor.close();
await record.close();
