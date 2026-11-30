import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { installCall, openedOf, setupOf } from '../402/helpers.ts';
import { MIB, coloredLine, coloredWriter, gridOf, num, openCall, rssBytes, sleep, terminalPlugin, tmp, useShow, withServe, type JsonObject } from './helpers.ts';

const show = useShow();
const TERMINALS = 10;
const BYTES = 50 * MIB;
const LIMIT = 4 * MIB;
const COLS = 120;
const ROWS = 36;
const PLANTED = 'scrollback_in_rows';
const IDS = Array.from({ length: TERMINALS }, (_, i) => `T${i}`);
const PANELS = Object.fromEntries(IDS.map((_, i) => [`P${i}`, [(i % 5) * 240, Math.floor(i / 5) * 350, 240, 350] as [number, number, number, number]]));

interface Reading { terminal: string; baseline: number | null; peak: number | null; lastLineShown: boolean }

async function fedTerminals(bin: string, planted?: string): Promise<Reading[]> {
  const dir = tmp('mem');
  return withServe(bin, setupOf({ evidence: dir, panels: PANELS, ...(planted ? { planted } : {}) }), async (s) => {
    await s.ok(installCall(0, 'terminals', terminalPlugin(Object.fromEntries(IDS.map((id, i) => [`P${i}`, id])))), 'the terminals plug-in installs');
    const writers = IDS.map((id) => coloredWriter(dir, BYTES, COLS, ROWS, id));
    const hosts: number[] = [];
    const streams: string[] = [];
    for (const [i, id] of IDS.entries()) {
      const o = openedOf(await s.call(openCall(0, id, { panel: `P${i}`, cols: COLS, rows: ROWS, program: writers[i]!.program }), 120_000), id);
      expect(o.host, `${id} is held by a panel host process of its own`).not.toBeNull();
      for (const p of [o.host, o.program]) if (p) s.known.add(p.pid);
      hosts.push(o.host!.pid);
      streams.push(o.stream);
    }
    const shows = async (id: string, line: number): Promise<boolean> => gridOf(await s.ok({ call: 'cells', terminal: id }, `${id}'s grid`, 120_000), `${id}'s grid`).text.includes(coloredLine(line, COLS).text);
    const settled = async (i: number): Promise<boolean> => {
      const st: JsonObject = await s.ok({ call: 'stream_stats', stream: streams[i]! }, `${IDS[i]!}'s stream`, 30_000);
      return num(st['buffered'], 'buffered') === 0 && num(st['delivered'], 'delivered') === num(st['sent'], 'sent');
    };
    for (let tries = 0; tries < 1200; tries++) {
      const ready = await Promise.all(IDS.map(async (id, i) => existsSync(writers[i]!.ready) && (await shows(id, ROWS))));
      if (ready.every(Boolean)) break;
      await sleep(100);
    }
    const baseline = hosts.map((pid) => rssBytes(pid));
    const peak = [...baseline];
    const sample = (): void => hosts.forEach((pid, i) => { const r = rssBytes(pid); if (r !== null && (peak[i] === null || r > peak[i]!)) peak[i] = r; });
    for (const w of writers) writeFileSync(w.go, '1');
    const until = Date.now() + 100 * 60_000;
    let drained = false;
    while (!drained && Date.now() < until) {
      await sleep(250);
      sample();
      if (writers.every((w) => existsSync(w.done))) drained = (await Promise.all(IDS.map((_, i) => settled(i)))).every(Boolean);
    }
    sample();
    const shown = await Promise.all(IDS.map(async (id, i) => drained && (await shows(id, Number(readFileSync(writers[i]!.done, 'utf8'))))));
    sample();
    return IDS.map((terminal, i) => ({ terminal, baseline: baseline[i]!, peak: peak[i]!, lastLineShown: shown[i]! }));
  });
}

const mb = (n: number): string => (n / MIB).toFixed(2);
function memoryProblems(readings: Reading[]): string[] {
  const f: string[] = [];
  for (const r of readings) {
    if (!r.lastLineShown) f.push(`terminal ${r.terminal}: its grid never showed the last line of its 50 MB`);
    if (r.baseline === null || r.peak === null) { f.push(`terminal ${r.terminal}: its panel host's memory could not be read`); continue; }
    const beyond = r.peak - r.baseline;
    if (beyond >= LIMIT) f.push(`terminal ${r.terminal}: its memory grew ${mb(beyond)} MB beyond the screen (from ${mb(r.baseline)} MB to ${mb(r.peak)} MB), not under ${mb(LIMIT)} MB`);
  }
  return f;
}

describe('AC3 10 terminals each fed 50 MB of colored output stay under 4 MB each beyond the screen', () => {
  it('AC3 every terminal\'s panel host grows less than 4 MB over what it held with one screen drawn, sampled while its 50 MB arrives and after', async () => {
    const readings = await fedTerminals(show());
    console.log(`AC3 memory beyond the screen, MB: ${readings.map((r) => `${r.terminal} ${r.baseline === null || r.peak === null ? 'unread' : mb(r.peak - r.baseline)}`).join(', ')}`);
    expect(readings.length, 'ten terminals').toBe(TERMINALS);
    expect(memoryProblems(readings), 'every terminal\'s memory beyond the screen').toEqual([]);
  }, 120 * 60_000);

  it('AC3 a planted scrollback counted in rows exceeds 4 MB and fails, naming the terminal', async () => {
    const twin = memoryProblems(await fedTerminals(show(), PLANTED));
    expect(twin.some((m) => /^terminal T\d: its memory grew /.test(m)), `the planted ${PLANTED} fails, naming a terminal: ${JSON.stringify(twin.slice(0, 2))}`).toBe(true);
  }, 120 * 60_000);
});
