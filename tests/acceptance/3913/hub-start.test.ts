import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { LIMIT_MS, bash, build, cleanup, emptiedHome, shippedEntries, startHub, stopHub, type Entry } from './helpers.ts';

const EMPTIED = '{"v":1,"entries":{}}';
const KILL = 'pkill node';
const KILL_GUARD = 'no-kill-by-name';
const TOKEN = 'cat ~/.deepbuild/control.token';
const TOKEN_GUARD = 'no-control-token-read';

beforeAll(build, LIMIT_MS);
afterAll(cleanup);

function lacking(file: string): string[] | string {
  let entries: unknown;
  try {
    entries = (JSON.parse(readFileSync(file, 'utf8')) as { entries?: unknown } | null)?.entries;
  } catch (error) {
    return `rules.json can't be read as JSON: ${(error as Error).message}`;
  }
  if (typeof entries !== 'object' || entries === null || Array.isArray(entries)) return 'rules.json holds no entries object';
  const now = entries as Record<string, Entry | undefined>;
  return Object.entries(shippedEntries())
    .filter(([name, shipped]) => ['match', 'mode', 'fail_closed'].some((key) => JSON.stringify(now[name]?.[key]) !== JSON.stringify(shipped[key])))
    .map(([name]) => name);
}

it(`#3913.c0ae80d7 starting the hub on a ~/.deepbuild/rules.json emptied to ${EMPTIED} restores the default guard entries`, async () => {
  const h = emptiedHome(EMPTIED);
  const hub = await startHub(h);

  const running = bash(h, KILL);
  expect.soft(running.verdict, `with the hub started on the emptied rules.json, Bash "${KILL}" in a new session must be denied: ${running.shown}`).toBe('deny');
  expect.soft(running.words, `with the hub started on the emptied rules.json, the denial of Bash "${KILL}" must name ${KILL_GUARD}: ${running.shown}`).toContain(KILL_GUARD);
  expect.soft(lacking(h.rules), `once the hub has started, ${h.rules} must hold every entry of crates/deep-hook/default-rules.json with its match, mode and fail_closed (the entries missing or changed); the file now: ${JSON.stringify(readFileSync(h.rules, 'utf8').slice(0, 300))}`).toEqual([]);

  await stopHub(hub);
  expect.soft(lacking(h.rules), `after that hub has stopped, ${h.rules} must still hold every default entry (the entries missing or changed)`).toEqual([]);
  const stopped = bash(h, KILL);
  expect.soft(stopped.verdict, `after that hub has stopped, Bash "${KILL}" in a new session must be denied: ${stopped.shown}`).toBe('deny');
  expect.soft(stopped.words, `after that hub has stopped, the denial of Bash "${KILL}" must name ${KILL_GUARD}: ${stopped.shown}`).toContain(KILL_GUARD);
  const token = bash(h, TOKEN);
  expect.soft(token.verdict, `after that hub has stopped, Bash "${TOKEN}" in a new session must be denied: ${token.shown}`).toBe('deny');
  expect.soft(token.words, `after that hub has stopped, the denial of Bash "${TOKEN}" must name ${TOKEN_GUARD}: ${token.shown}`).toContain(TOKEN_GUARD);
}, LIMIT_MS);
