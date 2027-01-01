import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect, it } from 'vitest';
import { buildShim, cleanup, imageAtCut, readLog, shimEnv, type NameEntry } from '../../../../tests/acceptance/1410/helpers.ts';
import { TEST_MS, aboutDoc, events, restartHub, t26, useWorld, type JsonObject } from '../../../../tests/acceptance/1721/helpers.ts';
import { deepShow } from '../../../../tests/acceptance/806/helpers.ts';

const world = useWorld('first');
afterAll(cleanup);
type World = ReturnType<typeof world>;

const board = (width: number): JsonObject => ({
  format: 1, profile: 'board', title: 'One card', description: 'One card of a given width.', size: [320, 200],
  items: { card: { id: 'card', kind: 'rect@1', name: 'Card', order: 'a0', params: { box: [0, 0, width, 40], paint: { fill: { role: 'ink' } } } } },
});

async function restartUnder(w: World, env: Record<string, string>): Promise<void> {
  const before = { ...process.env };
  Object.assign(process.env, env);
  try { await restartHub(w); } finally {
    for (const key of Object.keys(env)) {
      if (before[key] === undefined) delete process.env[key];
      else process.env[key] = before[key];
    }
  }
  await w.sessions[0]!.stand.hook(w.hub, 'PreToolUse');
}

const show = async (w: World, doc: string, width: number) => (await deepShow(w.sessions[0]!.stand, { doc, document: board(width), include: ['issues'] })).reply;
const recorded = async (w: World, doc: string) => aboutDoc(await events(w.hub), doc).filter((e) => e.kind === 'doc.patched').map((e) => Number(e.data.rev));
const told = (what: string, value: unknown) => console.log(`READING ${what}: ${JSON.stringify(value).slice(0, 1500)}`);

function damaged(evidence: string): string[] {
  const folders = readdirSync(evidence).filter((d) => /^[0-9a-f]{2}$/.test(d));
  const files = folders.flatMap((d) => readdirSync(join(evidence, d)).filter((f) => /^[0-9a-f]{62}$/.test(f)).map((f) => d + f));
  return files.filter((sha) => createHash('sha256').update(readFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)))).digest('hex') !== sha);
}

it('a preloaded library makes a write of the canvas core fail, and tears one, under the real hub', async () => {
  const w = world();
  const evidence = join(t26.rootOf(w.home), 'evidence');
  const [control, log, library] = ['fault-control', 'fault-log', 'faultshim.so'].map((name) => join(dirname(w.home), name));
  writeFileSync(control!, '');
  execFileSync('cc', ['-shared', '-fPIC', '-O1', '-o', library!, join(dirname(fileURLToPath(import.meta.url)), 'faultshim.c'), '-ldl']);
  await restartUnder(w, { LD_PRELOAD: library!, FAULT_CONTROL: control!, FAULT_LOG: log!, FAULT_WATCH: evidence, UV_USE_IO_URING: '0' });
  const lines = () => existsSync(log!) ? readFileSync(log!, 'utf8').split('\n').filter(Boolean).map((l) => l.split('\t')) : [];

  const doc = t26.ulid();
  const whole = await show(w, doc, 40);
  told('programs that write under evidence', [...new Set(lines().map(([, program]) => program))]);
  expect([whole.outcome, whole.rev]).toEqual(['presented', 1]);
  const core = lines().map(([, program]) => program!).find((p) => p.startsWith('deep'));
  expect(core, 'the library saw the canvas core write evidence').toBeDefined();

  writeFileSync(control!, `f ${core}\n`);
  const failed = await show(w, doc, 50);
  told('a show whose every core write failed', { outcome: failed.outcome, rev: failed.rev, code: failed.code, closure: failed.closure, issues: failed.issues });
  told('the revisions the record holds after it', await recorded(w, doc));
  expect(lines().filter(([fault]) => fault === 'f').length, 'writes the library failed').toBeGreaterThan(0);

  writeFileSync(control!, `t ${core}\n`);
  const torn = await show(w, t26.ulid(), 60);
  writeFileSync(control!, '');
  told('a show whose every core write was torn', { outcome: torn.outcome, rev: torn.rev, code: torn.code, closure: torn.closure, issues: torn.issues });
  const bad = damaged(evidence);
  told('files whose bytes are not their name', bad);
  expect(bad.length, 'a torn file stands under its name').toBeGreaterThan(0);
}, TEST_MS);

it('the power-cut model of #1410 drops a file the canvas core named and nobody synced', async () => {
  const w = world();
  const evidence = join(t26.rootOf(w.home), 'evidence');
  const log = join(dirname(w.home), 'sync.log');
  await restartUnder(w, shimEnv(buildShim(), log, { watch: evidence }));
  const doc = t26.ulid();
  const shown = await show(w, doc, 40);
  expect([shown.outcome, shown.rev]).toEqual(['presented', 1]);
  const entries = readLog(log);
  const named = entries.filter((e): e is NameEntry => e.kind === 'R' && (e.old ?? '').includes('/.tmp-put-'));
  told('files the core renamed into place', named.map((e) => e.path.slice(evidence.length)));
  expect(named.length, 'the library saw the canvas core name evidence').toBeGreaterThan(0);

  const image = join(dirname(w.home), 'after-the-cut');
  imageAtCut(entries, named[0]!.i + 1, evidence, image);
  expect(existsSync(named[0]!.path), 'the file is there without a cut').toBe(true);
  expect(existsSync(join(image, named[0]!.path.slice(evidence.length))), 'the cut comes before any sync').toBe(false);
  const kept = named.filter((e) => entries.some((s) => s.kind === 'S' && s.dev === e.dev && s.ino === e.ino));
  told('of those, the ones synced before the show was answered', kept.map((e) => e.path.slice(evidence.length)));
}, TEST_MS);
