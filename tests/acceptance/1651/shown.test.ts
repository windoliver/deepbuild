import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { App, appBinary, inconclusive, label, probeBinary, realWorld, settled, sha256, t26, useCleanup, type AxNode, type Spec } from '../1462/helpers.ts';
import { AC, MINUTES, SUITE, scaleKeys, sleep } from './helpers.ts';

useCleanup();

const PAGES = ['needs-you', 'session'] as const;
const STEPS = [100, 150] as const;
const LOOKS = ['light', 'dark'] as const;
type Page = (typeof PAGES)[number];
type Step = (typeof STEPS)[number];
type Look = (typeof LOOKS)[number];
const file = (page: Page, step: Step, look: Look): string => `${page}-${step}-${look}.png`;
const expected = (): string[] => [...PAGES.flatMap((p) => STEPS.flatMap((s) => LOOKS.map((l) => file(p, s, l)))), 'run.json'].sort();

const TITLE = 'Header layout';
const choice: NonNullable<Spec['ask']> = { kind: 'choice', question: 'Keep the old logo in the header?', options: [{ id: 'keep', label: 'Keep it', decision: 'none' }, { id: 'drop', label: 'Drop it', decision: 'none' }], recommended: 'keep', default: 'keep' };

const pressable = (key: string): string => (key === 'cmd-+' ? 'cmd-shift-=' : key);
const heightOf = (nodes: AxNode[], id: string): number | undefined => nodes.find((n) => n.identifier === id)?.frame[3];

interface Taste { verdict?: string | null; who?: string | null; when?: string | null; files?: Record<string, string>; note?: string }
const sorted = (files: Record<string, string>): string => JSON.stringify(Object.fromEntries(Object.entries(files).sort()));

async function pictures(bin: string, out: string): Promise<string[]> {
  const failures: string[] = [];
  const real = await realWorld([{ title: TITLE, ask: choice }, { title: 'Checkout page' }]);
  const session = real.sessions[0]!;
  const ask = real.asks[0]!;
  const row = `session:${session.id}`;
  const { keys } = scaleKeys();
  const onNeedsYou = async (app: App): Promise<string[]> => settled(async () => {
    const nodes = await app.nodes();
    return nodes.some((n) => [label(n), n.value].includes('Needs you')) && nodes.some((n) => n.identifier === ask.handle) ? [] : [`no "Needs you" heading with the row ${ask.handle}`];
  }, 30_000);
  const atStep = async (app: App, want: number | undefined): Promise<string[]> => settled(async () => {
    const h = heightOf(await app.nodes(), row);
    return h !== undefined && want !== undefined && Math.abs(h - want) <= 1 ? [] : [`the row ${row} is ${h} pt high, not ${want} pt`];
  }, 20_000);
  const take = async (app: App, page: Page, step: Step, look: Look): Promise<void> => {
    await sleep(800);
    await app.capture(join(out, file(page, step, look)));
  };
  let rowAt100: number | undefined;
  for (const look of LOOKS) {
    const first = await App.launch(real.world.home, bin, { DEEP_APP_APPEARANCE: look });
    try {
      const missing = await onNeedsYou(first);
      if (missing.length) { failures.push(`${look}, 100%: ${missing[0]}`); continue; }
      await first.key(pressable(keys.actual));
      await sleep(500);
      rowAt100 ??= heightOf(await first.nodes(), row);
      if (rowAt100 === undefined) { failures.push(`${look}: the list has no row ${row} to measure`); continue; }
      const back = await atStep(first, rowAt100);
      if (back.length) { failures.push(`${look}, Needs you after ⌘0: ${back[0]}`); continue; }
      await take(first, 'needs-you', 100, look);
      await first.pressId(row);
      const opened = await settled(async () => ((await first.address()) === `session/${session.id}` ? [] : [`the window shows ${await first.address()}, not session/${session.id}`]), 20_000);
      if (opened.length) { failures.push(`${look}: ${opened[0]}`); continue; }
      await take(first, 'session', 100, look);
      for (let i = 0; i < 3; i++) await first.key(pressable(keys.bigger));
      const grown = await atStep(first, rowAt100 * 1.5);
      if (grown.length) { failures.push(`${look}, session's page after ⌘+ three times: ${grown[0]}`); continue; }
      await take(first, 'session', 150, look);
    } finally {
      await first.stop();
    }
    const second = await App.launch(real.world.home, bin, { DEEP_APP_APPEARANCE: look });
    try {
      const missing = await onNeedsYou(second);
      if (missing.length) { failures.push(`${look}, 150%: ${missing[0]}`); continue; }
      await second.key(pressable(keys.actual));
      for (let i = 0; i < 3; i++) await second.key(pressable(keys.bigger));
      const grown = await atStep(second, (rowAt100 ?? Number.NaN) * 1.5);
      if (grown.length) { failures.push(`${look}, Needs you after ⌘+ three times: ${grown[0]}`); continue; }
      await take(second, 'needs-you', 150, look);
    } finally {
      await second.stop();
    }
  }
  return failures;
}

describe('#1651 shown to you', () => {
  it(`${AC.shown}: the check run takes Needs you and a session's page from the real app at the reference window, at 100% and 150%, light and dark, and reads INCONCLUSIVE unless a recorded taste call on exactly these files says they look right`, async () => {
    await probeBinary();
    const out = process.env.DA1651_SCREENS ?? t26.tempDir();
    mkdirSync(out, { recursive: true });
    const bin = await appBinary();
    const app = sha256(readFileSync(bin));
    const taste = JSON.parse(readFileSync(join(SUITE, 'TASTE.json'), 'utf8')) as Taste;
    const files = (): Record<string, string> => Object.fromEntries(expected().filter((f) => existsSync(join(out, f))).map((f) => [f, sha256(readFileSync(join(out, f)))]));
    const runFile = join(out, 'run.json');
    const kept = existsSync(runFile) && (JSON.parse(readFileSync(runFile, 'utf8')) as { app?: string }).app === app && sorted(files()) === sorted(taste.files ?? {});
    if (!kept) {
      expect(await pictures(bin, out), 'each page is on the real window\'s tree, at its step, before its picture is taken').toEqual([]);
      writeFileSync(runFile, `${JSON.stringify({ issue: 1651, criterion: 'AC6', app })}\n`);
    }
    const got = files();
    expect(Object.keys(got), `the run wrote every picture to ${out} (there: ${readdirSync(out).join(', ')})`).toEqual(expected());
    console.log(`AC6: pictures from this run in ${out}:\n${Object.entries(got).map(([f, h]) => `  ${f}  ${h}`).join('\n')}`);
    if (taste.verdict === null || taste.verdict === undefined) inconclusive('AC6: no taste call is recorded for these screenshots (TASTE.json holds none)');
    if (!taste.who || !taste.when) inconclusive('AC6: the taste call names no one or no time');
    if (sorted(taste.files ?? {}) !== sorted(got)) inconclusive('AC6: the recorded taste call was made on other pictures than this run\'s');
    expect(taste.verdict, `the recorded taste call says they don't look right: ${taste.note ?? ''}`).toBe('looks_right');
  }, 120 * MINUTES);
});
