import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { tasteOf } from '../307/judge.ts';
import { showScreen, type ShowScreen } from '../378/helpers.ts';
import {
  DOC, MS, REPO, Script, TIMEOUT, appendedOf, binOf, encodeApng, focusOf, inconclusive, ints, intsOf, logicOf, pngBytes, prebuild, presented, runShow,
  scenario, sha256, useTemp, type Image, type JsonObject, type JsonValue,
} from '../542/helpers.ts';
import { PICKED_TILE, WINDOW, cellBoxInWindow, cellCentreInWindow, cellIndex, gridDoc, type Cell } from './fixtures.ts';

const CRITERION = '#539.95971461';
const SUITE = '539-redraft-ac6-2';
const EVIDENCE = join(REPO, 'docs', 'evidence', SUITE);
const TASTE = join(REPO, 'tests', 'acceptance', SUITE, 'TASTE.json');
const PICKED: Cell = [7, 3];
const FOCUSED: Cell = [3, 2];
const ARROWS = ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowDown'];
const HOVERED: Cell[] = [[5, 8], [6, 8], [7, 8], [8, 8], [9, 8]];
const LOGIC_STEPS = 60;

prebuild('deep-show');
const temp = useTemp();

describe(`AC6 ${CRITERION} the check run's pictures of the grid's pick, keyboard focus and hover ghost, and the one taste call on them`, () => {
  it(`AC6 ${CRITERION} the app's window shows the 12 x 12 atlas grid with a pick on (7, 3), the keyboard focus on (3, 2) and the hover ghost, and the recorded call on exactly those pictures says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
    const [evidence, out, doc] = [temp(), temp(), DOC(6)];
    const played = (calls: JsonObject[]): JsonObject => scenario(evidence, [doc], calls, { rect: [0, 0, ...WINDOW], window: WINDOW });

    const s = new Script();
    const shown = s.present(doc, gridDoc(evidence));
    const [, picked] = s.click(cellCentreInWindow(PICKED));
    const entered = s.key('Tab');
    const moved = ARROWS.map((key) => s.key(key));
    const focused = moved.at(-1)!;
    const hovered = HOVERED.map((cell) => s.input({ type: 'move', pos: cellCentreInWindow(cell) }));
    const stepped = s.logic(doc, LOGIC_STEPS);

    const replies = runShow(binOf('deep-show'), played(s.calls), 'the pick, the focus and the hover');
    presented(replies[shown]!, 'the 12 x 12 grid');
    const entries = appendedOf(replies[picked]!, 'the click on (7, 3)').map((e) => [e['control'], e['value']]);
    expect(entries, 'the click on (7, 3) writes one entry, the pick of set 0, key (7, 3)').toEqual([['place', { set: 0, key: PICKED }]]);
    const tiles = ints(logicOf(replies[stepped]!, 'the rules on the input track'), LOGIC_STEPS - 1, 'rules.tile') ?? [];
    expect(tiles.flatMap((tile, i) => (tile === PICKED_TILE ? [i] : [])), 'the rules read the pick and turn cell (7, 3) alone gold').toEqual([cellIndex(PICKED)]);
    const focusedCell = (call: number, what: string): number[] => intsOf(focusOf(replies[call]!, what)?.split('#').pop() ?? '');
    expect(focusedCell(entered, 'after Tab'), 'Tab puts the keyboard focus on (0, 0)').toEqual([0, 0]);
    expect(focusedCell(focused, 'after the arrow keys'), 'Right three times and Down twice put it on (3, 2)').toEqual(FOCUSED);

    const windowAfter = (call: number, scale: number): ShowScreen => {
      const calls = s.calls.slice(0, call + 1);
      const t = Number(calls.at(-1)!['at']) + 300 * MS;
      const drawn = showScreen(binOf('deep-show'), { ...played(calls), t, scale }, join(out, `call-${call}-at-${scale}x.png`));
      expect([drawn.image.width, drawn.image.height], `the picture is the reference window at ${scale}x`).toEqual(WINDOW.map((points) => points * scale));
      return drawn;
    };
    const windowWithGhost = (move: number, scale: number): Image => {
      const drawn = windowAfter(hovered[move]!, scale);
      const ghost = drawn.items.find((item) => item.id === 'ghost')?.box.map(Math.round);
      expect(ghost, `the window draws the ghost on (${HOVERED[move]!.join(', ')}), the cell under the pointer`).toEqual(cellBoxInWindow(HOVERED[move]!));
      return drawn.image;
    };
    const files: Record<string, Buffer> = {
      'grid-pick.png': pngBytes(windowAfter(picked, 2).image),
      'grid-focus.png': pngBytes(windowAfter(focused, 2).image),
      'grid-hover.png': pngBytes(windowWithGhost(HOVERED.length - 1, 2)),
      'pick-focus-hover.apng': encodeApng([
        ...[shown, picked, entered, ...moved].map((call) => windowAfter(call, 1).image),
        ...HOVERED.map((_, move) => windowWithGhost(move, 1)),
      ], 2),
    };

    mkdirSync(EVIDENCE, { recursive: true });
    for (const [name, bytes] of Object.entries(files)) writeFileSync(join(EVIDENCE, name), bytes);
    const hashes = Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, sha256(bytes)]));
    const listed = Object.entries(hashes).map(([name, hash]) => `  docs/evidence/${SUITE}/${name}  ${hash}`).join('\n');
    console.log(`AC6 ${CRITERION}: the check run's pictures, from the app's window:\n${listed}`);

    const recorded = existsSync(TASTE) ? JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue : undefined;
    const taste = tasteOf(recorded, hashes, CRITERION, 539);
    if (taste.status === 'INCONCLUSIVE') inconclusive(`${taste.why}: attach these to the PR, show them in the session\n${listed}\nand record the answer in tests/acceptance/${SUITE}/TASTE.json (README: The taste call)`);
    expect(taste.status, taste.why).toBe('PASS');
    console.log(`AC6 ${CRITERION}: ${taste.why}`);
  }, TIMEOUT);
});
