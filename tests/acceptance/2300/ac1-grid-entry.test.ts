import { describe, expect, it } from 'vitest';
import { CONTROL, ECHO_WORDS, ROWS, padDoc, withEcho } from './fixtures.ts';
import {
  DOC, STEP, Script, TIMEOUT, appendedOf, entriesText, entryText, failsNaming, focusOf, hexOf, logicOf, none, padOf, prebuild, presented, runShow,
  scenario, trackOf, useTemp, wordsToBytes, type Button, type JsonObject, type Planted,
} from './helpers.ts';

const AC1 = 'AC1 #2300.008a0936';
prebuild();
const temp = useTemp();
const D = DOC(1);

function entryFailures(e: JsonObject, value: string, startAt: number, what: string): string[] {
  const out: string[] = [];
  if (e['control'] !== CONTROL) out.push(`${what}: the entry ${entryText(e)} is not ${CONTROL}'s`);
  if (e['value'] !== value) out.push(`${what}: the entry ${entryText(e)} does not hold the bytes ${hexOf(value)} ("${value}")`);
  if (e['writer'] !== 'you') out.push(`${what}: the entry ${entryText(e)} is not yours`);
  if (!(typeof e['serial'] === 'number' && Number.isInteger(e['serial']) && e['serial'] > 0)) out.push(`${what}: the entry ${entryText(e)} carries no gesture serial`);
  const t = Number(e['t']);
  if (!(t >= startAt && t <= startAt + STEP)) out.push(`${what}: the entry ${entryText(e)} is not stamped at the press of start (${startAt}) or within the step after it`);
  return out;
}

function failures(planted?: Planted): string[] {
  const ev = temp();
  const echo = withEcho(ev);
  const doc = padDoc('initials-cf', { control: { rows: ROWS }, echo });
  const s = new Script();
  s.present(D, doc);
  const tab = s.key('Tab');
  const named: [string, Button][] = [['south (opens)', 'south'], ['right', 'right'], ['right', 'right'], ['south (types C)', 'south'], ['down', 'down'], ['south (types F)', 'south']];
  const presses = named.map(([name, b]) => ({ name, at: s.pad(b) }));
  const start = s.pad('start');
  const track = s.track(D);
  const logic = s.logic(D, 180);
  const r = runShow(scenario(ev, D, s.calls, planted ? { planted } : {}), 'AC1 the grid types "CF"');
  presented(r[0]!, 'the initials fixture');
  expect(focusOf(r[tab]!, 'after Tab'), 'the fixture: Tab focuses the text control').toBe(CONTROL);
  const out: string[] = [];
  const pad = padOf(r[presses[0]!.at[0]]!, 'the first south');
  if (pad === null || pad.control !== CONTROL) out.push(`south on the focused ${CONTROL} does not open its grid: state.pad is ${JSON.stringify(pad)}`);
  else if (pad.focus.grapheme !== 'A') out.push(`${CONTROL}'s grid opens with the focus on "${pad.focus.grapheme}", not "A"`);
  for (const p of presses) {
    const wrote = p.at.flatMap((i) => appendedOf(r[i]!, p.name));
    if (wrote.length) out.push(`the press ${p.name} appended ${entriesText(wrote)}; the track holds no entry for the presses before start`);
  }
  const startAt = s.at(start[0]);
  const committed = start.flatMap((i) => appendedOf(r[i]!, 'start'));
  if (committed.length !== 1) out.push(`start appended ${entriesText(committed)}, not exactly one entry of ${CONTROL}`);
  else out.push(...entryFailures(committed[0]!, 'CF', startAt, 'start'));
  const mine = trackOf(r[track]!, 'the track').entries.filter((e) => e['control'] === CONTROL);
  if (mine.length !== 1) out.push(`the track holds ${mine.length} entries of ${CONTROL}: ${entriesText(mine)}, not one`);
  else if (committed.length === 1 && (mine[0]!['value'] !== committed[0]!['value'] || mine[0]!['t'] !== committed[0]!['t'])) out.push(`the track's entry ${entryText(mine[0]!)} is not the one start appended`);
  const run = logicOf(r[logic]!, 'the logic run');
  const read = run.steps.filter((st) => Number(st.arrays['echo.head']?.[0] ?? 0) !== 0);
  if (read.length !== 1) out.push(`${read.length} steps of echo read a commit of ${CONTROL} (steps ${read.map((st) => st.step).join(', ')}), not one`);
  else {
    const t = committed.length === 1 ? Number(committed[0]!['t']) : startAt;
    const k = Math.ceil(t / STEP);
    const st = read[0]!;
    const bytes = wordsToBytes(st.arrays['echo.head'] ?? []);
    if (st.step !== k && st.step !== k + 1) out.push(`step ${st.step} reads ${CONTROL}'s commit, not the step after start (${k} or ${k + 1})`);
    const hex = [...bytes].map((x) => x.toString(16).padStart(2, '0'));
    if (bytes.length !== 4 * ECHO_WORDS || hex.slice(0, 8).join(' ') !== '02 00 00 00 43 46 00 00') out.push(`step ${st.step} reads ${CONTROL}'s slot as ${hex.join(' ')}, not length 2, the bytes 43 46 and zero bytes to 8`);
  }
  return out;
}

describe(`${AC1} the grid writes one entry at commit`, () => {
  it(`${AC1} south opens the grid on "A"; right, right, south, down, south and start write exactly one entry of bytes 43 46 at the step after start, and none before it`, () => {
    none(failures(), 'the grid typing "CF"');
  }, TIMEOUT);

  it(`${AC1} a planted grid that writes an entry for each letter writes two and fails, naming the control`, () => {
    failsNaming(failures('pad_entry_per_letter'), [/initials/, /appended/], 'the planted pad_entry_per_letter');
  }, TIMEOUT);
});
