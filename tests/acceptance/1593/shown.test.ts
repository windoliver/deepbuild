import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { App, probeBinary, settled, useCleanup } from '../1454/helpers.ts';
import {
  ENTRIES, blocked, cleanup, contactSheetApp, inconclusive, run, sha256File, sleep, sorted, tempDir, type Taste,
} from '../1592/helpers.ts';
import { AC, THEMES, type Theme } from './helpers.ts';

useCleanup();
afterAll(cleanup, 60_000);
const SUITE = fileURLToPath(new URL('./', import.meta.url));
const FOCUSED_ROW = 'contact-sheet:focused-row';
const TILES = [...ENTRIES.map((entry) => `contact-sheet:mark:${entry}`), FOCUSED_ROW];
const file = (theme: Theme): string => `contact-sheet-${theme}.png`;
const expected = (): string[] => [...THEMES.map(file), 'run.json'].sort();

interface AxNode { identifier: string | null; children: AxNode[] }
const axFlat = (n: AxNode, into: AxNode[] = []): AxNode[] => { into.push(n); for (const c of n.children) axFlat(c, into); return into; };

async function identifiers(pid: number): Promise<Set<string>> {
  const t1459 = await import('../1459/helpers.ts');
  const r = await t1459.run(await t1459.probeBinary(), ['tree', String(pid)], undefined, 60_000);
  if (r.code !== 0) blocked(`#1459's probe couldn't read the window's tree: ${r.stderr.slice(-300)}`);
  return new Set((JSON.parse(r.stdout) as { tree: AxNode }[]).flatMap((w) => axFlat(w.tree)).map((n) => n.identifier).filter((id): id is string => !!id));
}

async function screenLocked(): Promise<boolean> {
  const r = await run('/usr/sbin/ioreg', ['-n', 'Root', '-d1', '-a']);
  return /<key>CGSSessionScreenIsLocked<\/key>\s*<true\/>/.test(r.stdout);
}

async function take(binary: string, theme: Theme, out: string): Promise<string[]> {
  const app = await App.launch({ home: tempDir('da1593-'), binary, args: ['--contact-sheet'], env: { DEEP_APP_APPEARANCE: theme } });
  try {
    const missing = await settled(async () => { const held = await identifiers(app.pid); return TILES.filter((t) => !held.has(t)); }, 30_000);
    if (missing.length) return [`${theme}: the contact sheet's window holds no ${missing.join(', ')}`];
    await app.front();
    await sleep(800);
    const window = await app.mainWindow();
    const picture = await app.capture(file(theme).replace(/\.png$/, ''), window);
    if (picture.width !== window.frame[2]! * 2 || picture.height !== window.frame[3]! * 2) inconclusive(`AC6: ${file(theme)} is ${picture.width} × ${picture.height} px, not twice the window's ${window.frame[2]} × ${window.frame[3]} pt`);
    copyFileSync(picture.path, join(out, file(theme)));
    return [];
  } finally {
    await app.stop();
  }
}

describe(`#1593 ${AC.shown} shown to you`, () => {
  it(`${AC.shown}: the check run takes every status mark and a focused row from the real app in light and dark, and reads INCONCLUSIVE unless a recorded taste call on exactly these files says they look right`, async () => {
    if (process.platform !== 'darwin') blocked(`the app draws on macOS only; this is ${process.platform}`);
    const binary = await contactSheetApp();
    await probeBinary();
    await (await import('../1459/helpers.ts')).probeBinary();
    if (await screenLocked()) blocked('the screen is locked, so no window\'s pixels can be captured');
    const out = process.env.DA1593_SCREENS ?? tempDir('da1593-');
    mkdirSync(out, { recursive: true });
    const app = sha256File(binary);
    const taste = JSON.parse(readFileSync(join(SUITE, 'TASTE.json'), 'utf8')) as Taste;
    const files = (): Record<string, string> => Object.fromEntries(expected().filter((f) => existsSync(join(out, f))).map((f) => [f, sha256File(join(out, f))]));
    const runFile = join(out, 'run.json');
    const kept = existsSync(runFile) && (JSON.parse(readFileSync(runFile, 'utf8')) as { app?: string }).app === app && sorted(files()) === sorted(taste.files ?? {});
    if (!kept) {
      const missing: string[] = [];
      for (const theme of THEMES) missing.push(...await take(binary, theme, out));
      expect(missing, 'every status mark and the focused row are on the contact sheet\'s tree before its picture is taken').toEqual([]);
      writeFileSync(runFile, `${JSON.stringify({ issue: 1593, criterion: 'AC6', app, tiles: TILES })}\n`);
    }
    const got = files();
    expect(Object.keys(got), `the run wrote both pictures and run.json to ${out} (there: ${readdirSync(out).join(', ')})`).toEqual(expected());
    console.log(`AC6: the contact sheet from this run in ${out}:\n${Object.entries(got).map(([f, h]) => `  ${f}  ${h}`).join('\n')}`);
    if (taste.verdict === null || taste.verdict === undefined) inconclusive('AC6: no taste call is recorded for these pictures (TASTE.json holds none)');
    if (!taste.who || !taste.when) inconclusive('AC6: the taste call names no one or no time');
    if (sorted(taste.files ?? {}) !== sorted(got)) inconclusive('AC6: the recorded taste call was made on other pictures than this run\'s');
    expect(taste.verdict, `the recorded taste call says they don't look right: ${taste.note ?? ''}`).toBe('looks_right');
  }, 240 * 60_000);
});
