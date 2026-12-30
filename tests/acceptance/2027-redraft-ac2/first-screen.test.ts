import { cpSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  byId, cleanup, flat, listRows, makeWorld, MIN, REFERENCE, REPO, replicaOf, tempDir,
  type SessionSpec, type SNode, type Snapshot,
} from '../1461/helpers.ts';

const CRITERION = '#2027.7a7f1329';
const GADGET_LABEL = 'Written by an agent';
const QUESTIONS = [
  'Keep the cart on SQLite or plain files?',
  'Which header colour on the login page?',
  'Store the guide index on SQLite or plain files?',
  'Ship the release notes as one page or one per version?',
  'Cache search results in memory or on disk?',
  'Retry a failed payment once or three times?',
  'Rank synonyms before or after exact matches?',
  'Which font for the API guide headings?',
  'Split the checkout page into two steps or keep one?',
  'Keep the login flow on cookies or tokens?',
];
const PROJECTS = ['shop', 'docs', 'search'];
const TEN_ASKS: SessionSpec[] = QUESTIONS.map((question, i): SessionSpec => ({
  key: `s${i + 1}`,
  project: PROJECTS[i % PROJECTS.length]!,
  title: `Session ${i + 1}`,
  state: 'finished',
  asks: [{ kind: i % 3 === 1 ? 'taste' : 'choice', question }],
}));

function installTenGadgets(): { panel: string; area: 'home' }[] {
  const base = tempDir();
  return Array.from({ length: 10 }, (_, i) => {
    const panel = join(base, `gadget-${i + 1}`);
    cpSync(join(REPO, 'crates', 'deep-app', 'panels', '338-home'), panel, { recursive: true });
    return { panel, area: 'home' as const };
  });
}

const screenOf = (s: Snapshot): number[] => [0, 0, s.window.size[0]! * s.window.scale, s.window.size[1]! * s.window.scale];
const onScreen = (b: number[], screen: number[]): boolean =>
  b[2]! > 0 && b[3]! > 0 && b[0]! >= screen[0]! - 1 && b[1]! >= screen[1]! - 1 && b[0]! + b[2]! <= screen[2]! + 1 && b[1]! + b[3]! <= screen[3]! + 1;
const touchesScreen = (b: number[], screen: number[]): boolean =>
  b[2]! > 0 && b[3]! > 0 && b[0]! < screen[2]! && b[1]! < screen[3]! && b[0]! + b[2]! > 0 && b[1]! + b[3]! > 0;
const gadgetsIn = (s: Snapshot): SNode[] => flat(s.tree).filter((n) => n.name === GADGET_LABEL);
const bottom = (b: number[]): number => b[1]! + b[3]!;

function firstScreenFailures(s: Snapshot, handles: string[], address: string | null): string[] {
  const out: string[] = [];
  const screen = screenOf(s);
  if (s.window.size[0] !== REFERENCE.width || s.window.size[1] !== REFERENCE.height || s.window.scale !== 2) {
    out.push(`the window is ${s.window.size.join('×')} at ${s.window.scale}×, not the reference window ${REFERENCE.width}×${REFERENCE.height} at 2×`);
  }
  const rows = listRows(s);
  const above: { what: string; bounds: number[] }[] = [];
  for (const handle of handles) {
    const row = rows.find((n) => n.id === handle);
    if (!row) { out.push(`Needs you draws no row for ${handle}`); continue; }
    if (!onScreen(row.bounds, screen)) out.push(`the row for ${handle} at [${row.bounds.join(', ')}] is not on the first screen [${screen.join(', ')}]`);
    above.push({ what: `the row for ${handle}`, bounds: row.bounds });
  }
  const card = byId(s, 'question-card');
  if (!card) out.push('the first screen shows no presented card (no node with id "question-card")');
  else {
    if (!onScreen(card.bounds, screen)) out.push(`the presented card at [${card.bounds.join(', ')}] is not on the first screen [${screen.join(', ')}]`);
    above.push({ what: 'the presented card', bounds: card.bounds });
  }
  if (!address || !handles.some((h) => address === h.replace(/^ask:/, 'ask/'))) out.push(`the first screen's page is ${String(address)}, not an open ask's page`);
  for (const [i, gadget] of gadgetsIn(s).entries()) {
    if (!touchesScreen(gadget.bounds, screen)) continue;
    for (const a of above) {
      if (gadget.bounds[1]! < bottom(a.bounds)) out.push(`gadget ${i + 1} at [${gadget.bounds.join(', ')}] is drawn above the bottom of ${a.what} at [${a.bounds.join(', ')}]`);
    }
  }
  return out;
}

afterAll(cleanup, 60_000);

describe(`${CRITERION} Needs you's first screen at the reference window`, () => {
  it(`${CRITERION}: with ten open asks and ten gadgets installed, every ask's row and the presented card are on the first screen, above every gadget`, async () => {
    const world = await makeWorld(TEN_ASKS);
    const handles = world.asks.map((a) => a.handle);
    const r = await replicaOf(world, { size: [REFERENCE.width, REFERENCE.height], scale: 2, theme: 'light', panels: installTenGadgets() });
    try {
      await r.wait(2000);
      const first = await r.see();
      const failures = [
        ...(handles.length === 10 ? [] : [`the world holds ${handles.length} open asks, not 10`]),
        ...firstScreenFailures(first.snapshot, handles, first.address),
      ];
      await r.open('project/shop');
      await r.wait(1000);
      const installed = gadgetsIn((await r.see()).snapshot).length;
      if (installed !== 10) failures.push(`the project page draws ${installed} gadgets in home, not the 10 installed`);
      expect(failures, 'the first screen with ten open asks and ten gadgets').toEqual([]);
    } finally {
      await r.stop();
    }
  }, 30 * MIN);
});
