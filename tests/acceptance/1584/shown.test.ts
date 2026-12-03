import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, expect, test } from 'vitest';
import { App, appBinary, inconclusive, named, probeBinary, sha256File, t806 } from '../1454/helpers.ts';
import { AC5, QUESTION, blocked, cleanup, endedAt, killAndWatch, localHhmm, permissionWorld, sleep, tasteFile, tempDir } from './helpers.ts';

afterAll(cleanup, 60_000);
afterAll(() => t806.cleanup(), 60_000);

const BEFORE = 'card-before.png';
const AFTER = 'card-after.png';
const RUN = 'run.json';
const EXPECTED = [AFTER, BEFORE, RUN];

interface Taste { verdict?: string | null; who?: string | null; when?: string | null; files?: Record<string, string>; note?: string }
const sorted = (files: Record<string, string>): string => JSON.stringify(Object.fromEntries(Object.entries(files).sort()));

async function onWindow(app: App, want: (names: string[]) => boolean, ms: number): Promise<string[]> {
  const until = Date.now() + ms;
  for (;;) {
    const names = named(await app.tree()).map((n) => n.name);
    if (want(names) || Date.now() > until) return names;
    await sleep(500);
  }
}

test(`${AC5}: shown to you: the check run takes the card before and after its asker is killed from the real app, and reads INCONCLUSIVE unless one recorded taste call on exactly these pictures says it reads well`, async () => {
  if (process.platform !== 'darwin') blocked(`the app draws on macOS only; this is ${process.platform}`);
  await probeBinary();
  const binary = await appBinary().catch((error: Error) => blocked(`the real app doesn't build here: ${error.message.slice(0, 600)}`));
  const out = process.env.DA1584_SCREENS ?? tempDir();
  mkdirSync(out, { recursive: true });
  const w = await permissionWorld();
  const app = await App.launch({ home: w.h.home, binary });
  const failures: string[] = [];
  try {
    const live = await onWindow(app, (names) => names.some((n) => n.includes(QUESTION)), 60_000);
    if (!live.some((n) => n.includes(QUESTION))) failures.push(`before the kill, no node of the real window names ask ${w.ask}'s question "${QUESTION}": ${JSON.stringify(live).slice(0, 800)}`);
    else copyFileSync((await app.capture('card-before')).path, join(out, BEFORE));
    const c = await killAndWatch(w);
    const time = localHhmm(endedAt(w, c) ?? c.killedAt);
    const closed = (names: string[]) => names.some((n) => n.includes(QUESTION)) && names.some((n) => n.includes(time));
    const after = await onWindow(app, closed, 60_000);
    if (!closed(after)) failures.push(`after the kill, the real window doesn't keep ask ${w.ask}'s card saying when session ${w.session} ended (${time}): ${JSON.stringify(after).slice(0, 800)}`);
    else copyFileSync((await app.capture('card-after')).path, join(out, AFTER));
  } finally {
    await app.stop();
  }
  expect(failures, `${AC5}: each picture is taken only once its card is on the real window`).toEqual([]);
  writeFileSync(join(out, RUN), `${JSON.stringify({ issue: 1584, criterion: 'AC5', app: sha256File(binary) })}\n`);
  const got = Object.fromEntries(EXPECTED.filter((f) => existsSync(join(out, f))).map((f) => [f, sha256File(join(out, f))]));
  expect(Object.keys(got).sort(), `${AC5}: the run wrote both pictures and run.json to ${out} (there: ${readdirSync(out).join(', ')})`).toEqual(EXPECTED);
  console.log(`${AC5}: pictures from this run in ${out}:\n${Object.entries(got).map(([f, h]) => `  ${f}  ${h}`).join('\n')}`);
  const taste = JSON.parse(readFileSync(tasteFile, 'utf8')) as Taste;
  if (taste.verdict === null || taste.verdict === undefined) inconclusive(`${AC5}: no taste call is recorded for these pictures (TASTE.json holds none)`);
  if (!taste.who || !taste.when) inconclusive(`${AC5}: the taste call names no one or no time`);
  if (sorted(taste.files ?? {}) !== sorted(got)) inconclusive(`${AC5}: the recorded taste call was made on other pictures than this run's`);
  expect(taste.verdict, `${AC5}: the recorded taste call says the card doesn't read well: ${taste.note ?? ''}`).toBe('reads_well');
}, 3_600_000);
