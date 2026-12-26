import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { runScreen } from '../1217/helpers.ts';
import {
  DOC, MS, REPO, Script, TIMEOUT, appendedOf, arr, binOf, decodePng, encodeApng, focusOf, inconclusive, num, obj, pngBytes, prebuild, presented, runShow, scenario,
  scopeView, sha256, show, str, toPanel, useTemp, type Image, type JsonValue, type Pt, type Rect,
} from '../542/helpers.ts';
import { PAGE, SIDE, cellCentre, fromCorner, gridDoc } from './fixtures.ts';

prebuild('deep-show');
const temp = useTemp();

const CRITERION = '#539.95971461';
const FOLDER = '539-redraft-ac6';
const TASTE = join(REPO, 'tests', 'acceptance', FOLDER, 'TASTE.json');
const D = DOC(539);
const WINDOW: Pt = [1512, 982];
const PANEL: Rect = [0, 0, 4 * PAGE[0], 4 * PAGE[1]];
const KEYS = ['Tab', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowDown'];
const HOVERED: Pt[] = [[6, 5], [7, 6], [8, 7], [9, 8]];

interface Drawn { image: Image; boxOf: (item: string) => Rect }
const cellBox = ([x, y, w, h]: Rect, [cx, cy]: Pt): Rect => [x + (cx * w) / SIDE, y + (cy * h) / SIDE, w / SIDE, h / SIDE];

it(`${CRITERION} the app's window is pictured with a pick on the 12 x 12 atlas grid, its keyboard focus on cell (3, 2) and the hover ghost, and the call recorded on exactly those pictures says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
  const bin = binOf('deep-show');
  const evidence = temp();
  const out = temp();
  const doc = gridDoc(evidence);
  const placed = { rect: PANEL, window: WINDOW };
  const view = scopeView(bin, evidence, D, doc, placed, 'the grid in the reference window');

  const s = new Script();
  s.present(D, doc);
  const rest = s.scope();
  const [, pick] = s.click(toPanel(view, fromCorner([120, 56])));
  const keys = KEYS.map((key) => s.key(key));
  const hovers = HOVERED.map((cell) => s.input({ type: 'move', pos: toPanel(view, cellCentre(cell)) }));
  const [focus, hover] = [keys.at(-1)!, hovers.at(-1)!];

  const replies = runShow(bin, scenario(evidence, [D], s.calls, placed), 'the pick, the keys and the hover');
  presented(replies[0]!, 'the grid in the reference window');
  const picks = appendedOf(replies[pick]!, 'the click').map((entry) => ({ control: entry['control'], value: entry['value'] }));
  expect(picks, 'the click at (120, 56) from the grid\'s corner writes one entry, the pick of cell (7, 3)').toEqual([{ control: 'place', value: { set: 0, key: [7, 3] } }]);
  expect(focusOf(replies[focus]!, KEYS.join(', ')), 'Tab, Right three times and Down twice focus cell (3, 2)').toBe('terrain#3,2');

  const draw = (last: number, scale: number, name: string): Drawn => {
    const calls = s.calls.slice(0, last + 1);
    const png = join(out, name);
    const answer = runScreen(bin, scenario(evidence, [D], calls, placed), png, num(calls[last]!['at'], `${name}: the last call's time`) + 300 * MS, scale, name);
    expect(answer['ok'], `${name}: deep-show screen draws the window: ${show(answer)}`).toBe(true);
    const items = arr(answer['items'], `${name}: the items drawn`).map((item) => obj(item, `${name}: an item drawn`));
    return {
      image: decodePng(readFileSync(png)),
      boxOf: (id) => arr(items.find((item) => item['id'] === id)?.['box'], `${name}: the box of ${id}`).map((v) => Math.round(num(v, `${name}: the box of ${id}`))) as Rect,
    };
  };
  const stills = { 'pick.png': draw(pick, 2, 'pick.png'), 'focus.png': draw(focus, 2, 'focus.png'), 'hover.png': draw(hover, 2, 'hover.png') };
  for (const [name, { image, boxOf }] of Object.entries(stills)) {
    expect([image.width, image.height], `${name} is the reference window at 2 device pixels a point`).toEqual([2 * WINDOW[0], 2 * WINDOW[1]]);
    expect(boxOf('picked'), `${name}: the block the rules put down lies on the picked cell (7, 3)`).toEqual(cellBox(boxOf('terrain'), [7, 3]));
  }
  const { boxOf } = stills['hover.png'];
  expect(boxOf('ghost'), 'hover.png: the ghost lies on the cell under the pointer, (9, 8)').toEqual(cellBox(boxOf('terrain'), HOVERED.at(-1)!));
  const frames = [rest, pick, ...keys, ...hovers].map((last, k) => draw(last, 1, `frame-${k}.png`).image);

  const files: Record<string, Buffer> = {
    ...Object.fromEntries(Object.entries(stills).map(([name, { image }]) => [name, pngBytes(image)])),
    'pick-focus-hover.apng': encodeApng(frames, 2),
  };
  const folder = join(REPO, 'docs', 'evidence', FOLDER);
  mkdirSync(folder, { recursive: true });
  for (const [name, bytes] of Object.entries(files)) writeFileSync(join(folder, name), bytes);
  const hashes: Record<string, string> = Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, sha256(bytes)]));
  const listed = Object.entries(hashes).map(([name, sha]) => `  docs/evidence/${FOLDER}/${name}  ${sha}`).join('\n');
  console.log(`${CRITERION}: the check run's pictures:\n${listed}`);

  if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them to the owner\n${listed}\nand record the answer in tests/acceptance/${FOLDER}/TASTE.json (README: The taste call)`);
  const call = obj(JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue, 'TASTE.json');
  expect([call['issue'], call['criterion']], 'TASTE.json: issue and criterion').toEqual([539, CRITERION]);
  expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
  const [who, when] = [str(call['who'], 'TASTE.json: who'), str(call['when'], 'TASTE.json: when')];
  expect(who.trim(), 'TASTE.json: who made the call').not.toBe('');
  expect(when, 'TASTE.json: when, an ISO 8601 time').toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d/);
  const judged = obj(call['screenshots'], 'TASTE.json: screenshots');
  const other = [...new Set([...Object.keys(hashes), ...Object.keys(judged)])].filter((name) => judged[name] !== hashes[name]);
  if (other.length) inconclusive(`the recorded call (${who}, ${when}) was made on other pictures than this run's: ${other.join(', ')}; this run's are\n${listed}\nand wait for a new call`);
  if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${who}, ${when}) says these don't look right: ${String(call['note'] ?? 'it left no note')}`);
  console.log(`${CRITERION}: the taste call (${who}, ${when}) on these pictures: looks right`);
}, TIMEOUT);
