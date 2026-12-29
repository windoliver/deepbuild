import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  byId, cleanup, listRows, makeWorld, MIN, px, REFERENCE, replicaOf, tempDir, wordsOf,
  type SessionSpec, type Snapshot,
} from '../1461/helpers.ts';

const QUESTIONS = [
  'Keep the cart on SQLite or plain files?',
  'Store the guide index on SQLite or plain files?',
  'Cache search results in memory or on disk?',
  'Ship the login page with or without the banner?',
  'Bill monthly or yearly by default?',
  'Split the API guide into two pages or keep one?',
  'Rank synonyms before or after exact matches?',
  'Send release notes by mail or only post them?',
  'Retry failed checkouts once or three times?',
  'Keep the old docs URL as a redirect or drop it?',
];

const TEN_ASKS: SessionSpec[] = QUESTIONS.map((question, i) => ({
  key: `s${i + 1}`,
  project: i < 5 ? 'shop' : 'docs',
  title: `Task ${i + 1}`,
  state: 'finished',
  asks: [{ kind: 'choice', question }],
}));

const GADGETS = Array.from({ length: 10 }, (_, i) => ({ name: `gadget-${i + 1}`, words: `Gadget ${i + 1}` }));

afterAll(cleanup, 60_000);

function gadgetFolders(): { panel: string; view: { name: string }; area: 'home' }[] {
  const base = tempDir();
  return GADGETS.map((g) => {
    const dir = join(base, g.name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'main.js'), [
      'import { View, div } from "@deepbuild/panel";',
      '',
      'export default class Gadget extends View {',
      '  render() {',
      `    return div().size_full().p(8).child(${JSON.stringify(g.words)});`,
      '  }',
      '}',
      '',
    ].join('\n'));
    return { panel: dir, view: { name: g.name }, area: 'home' };
  });
}

const SCREEN = [0, 0, px(REFERENCE.width), px(REFERENCE.height)];
const onFirstScreen = (b: number[]): boolean => b[0]! >= SCREEN[0]! && b[1]! >= SCREEN[1]! && b[0]! + b[2]! <= SCREEN[2]! && b[1]! + b[3]! <= SCREEN[3]!;
const gadgetRuns = (s: Snapshot, words: string) => (s.runs ?? []).filter((r) => r.text.trim() === words);

async function firstScreenFailures(): Promise<string[]> {
  const w = await makeWorld(TEN_ASKS);
  const r = await replicaOf(w, { size: [REFERENCE.width, REFERENCE.height], panels: gadgetFolders() });
  try {
    const out: string[] = [];
    await r.wait(1000);
    const s = (await r.see()).snapshot;
    const rows = listRows(s);
    const askRows = w.asks.map((a) => ({ ask: a, row: rows.find((n) => n.id === a.handle) }));
    for (const { ask, row } of askRows) {
      if (!row) out.push(`Needs you has no row for ${ask.handle} ("${ask.question}")`);
      else if (!onFirstScreen(row.bounds)) out.push(`the row for ${ask.handle} ("${ask.question}") is at [${row.bounds.join(', ')}], off the first screen [${SCREEN.join(', ')}]`);
    }
    const drawn = askRows.filter((a) => a.row).sort((a, b) => a.row!.bounds[1]! - b.row!.bounds[1]!);
    const card = byId(s, 'question-card');
    if (!card) out.push('the first screen shows no presented card (no node with id "question-card")');
    else {
      if (!onFirstScreen(card.bounds)) out.push(`the presented card is at [${card.bounds.join(', ')}], off the first screen [${SCREEN.join(', ')}]`);
      const next = drawn[0]?.ask;
      if (next && !wordsOf(s, card).includes(next.question)) out.push(`the presented card isn't the first row's ask ${next.handle} ("${next.question}"): it reads "${wordsOf(s, card).slice(0, 160)}"`);
    }
    const floor = Math.max(...drawn.map((a) => a.row!.bounds[1]! + a.row!.bounds[3]!), card ? card.bounds[1]! + card.bounds[3]! : 0);
    for (const g of GADGETS) {
      for (const run of gadgetRuns(s, g.words)) {
        if (run.bounds[1]! < SCREEN[3]! && run.bounds[1]! < floor) out.push(`${g.name} is drawn at y ${run.bounds[1]} on the first screen, above the bottom of Needs you's rows and card at y ${floor}`);
      }
    }
    return [...out, ...await uninstalledGadgets(w)];
  } finally {
    await r.stop();
  }
}

async function uninstalledGadgets(w: { home: string }): Promise<string[]> {
  const r = await replicaOf(w, { size: [REFERENCE.width, 4000], panels: gadgetFolders() });
  try {
    await r.open('project/shop');
    await r.wait(1000);
    const home = (await r.see()).snapshot;
    return GADGETS.filter((g) => gadgetRuns(home, g.words).length === 0).map((g) => `${g.name} isn't installed: project/shop's home area draws no "${g.words}"`);
  } finally {
    await r.stop();
  }
}

describe('Needs you on the first screen with ten asks and ten gadgets', () => {
  it('#2027.7a7f1329: at the reference window, with ten open asks and ten gadgets installed, every ask\'s row and the presented card are on the first screen, above every gadget', async () => {
    expect(await firstScreenFailures()).toEqual([]);
  }, 30 * MIN);
});
