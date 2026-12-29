import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC2, REPO, TIMEOUT, failsNaming, none, once, show, showBin, tempDir } from './helpers.ts';
import type { Obj } from './level.ts';

const GALLERY = join(REPO, 'crates', 'deep-show', 'gallery', 'gallery.json');
const WALL_CLOCK = 'logic_reads_wall_clock';

interface Stored { name: string; step: number; deepHash: Record<string, string> }
const storedGames = once((): Stored[] => {
  const index = JSON.parse(readFileSync(GALLERY, 'utf8')) as Obj;
  return (index['examples'] as Obj[]).filter((e) => e['golden'] && typeof e['golden']['deep_hash'] === 'object' && Object.keys(e['golden']['deep_hash']).length > 0)
    .map((e) => ({ name: String(e['name']), step: Number(e['golden']['step']), deepHash: e['golden']['deep_hash'] as Record<string, string> }));
});

function corpusRun(planted?: string): Obj[] {
  const dir = tempDir('corpus');
  mkdirSync(join(dir, 'home'));
  mkdirSync(join(dir, 'evidence'));
  const scenario = {
    evidence: join(dir, 'evidence'),
    sessions: { 'sess-6075': { thread: 'thread-6075', name: 'Test agent: the gallery', process: { pid: 4100, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 4100, ppid: 3000, start: 1_000 }],
    panels: { main: { rect: [0, 0, 1280, 720] } }, docs: {},
    ...(planted ? { planted } : {}),
    calls: [{ call: 'corpus_run' }],
  };
  const ran = spawnSync(showBin(), ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 2 * 1024 ** 3, timeout: 3_000_000, killSignal: 'SIGKILL', env: { ...process.env, HOME: join(dir, 'home') } });
  const answer = JSON.parse((ran.stdout ?? '').split('\n').find((l) => l !== '') ?? 'null') as Obj | null;
  expect(answer?.['ok'], `deep-show run takes the corpus_run scenario${planted ? ` planted ${planted}` : ''}: ${show(answer)} ${show((ran.stderr ?? '').slice(-600))}`).toBe(true);
  const reply = (answer!['replies'] as Obj[])[0]!;
  expect(Array.isArray(reply['runs']), `corpus_run answers its runs: ${show(reply)}`).toBe(true);
  return reply['runs'] as Obj[];
}

function hashFailures(games: readonly Stored[], runs: readonly Obj[]): string[] {
  return games.flatMap((game) => {
    const run = runs.find((r) => r['name'] === game.name);
    if (!run) return [`${game.name}: the corpus run holds no run of it`];
    const golden = (run['golden'] ?? {}) as Obj;
    const same = golden['verdict'] === 'PASS' && JSON.stringify(Object.entries(golden['deep_hash'] ?? {}).sort()) === JSON.stringify(Object.entries(game.deepHash).sort());
    return same ? [] : [`${game.name}: at step ${game.step} its stored golden deep hash is ${show(game.deepHash)}, and the corpus run reads ${show(golden['deep_hash'] ?? null)} with the golden ${show(golden['verdict'] ?? null)}`];
  });
}

describe(`${AC2} each shipped logic game's stored hashes still match`, () => {
  it(`${AC2} corpus_run plays every gallery logic game and reads its stored golden deep hash at its golden step`, () => {
    const games = storedGames();
    expect(games.length, 'the gallery stores golden deep hashes for its logic games').toBeGreaterThan(0);
    none(hashFailures(games, corpusRun()), 'each shipped logic game against its stored hashes');
  }, TIMEOUT);

  it(`${AC2} planted ${WALL_CLOCK}: a logic module whose hashes change fails, naming the game`, () => {
    const games = storedGames();
    failsNaming(hashFailures(games, corpusRun(WALL_CLOCK)), [games[0]!.name, 'golden'], `planted ${WALL_CLOCK}`);
  }, TIMEOUT);
});
