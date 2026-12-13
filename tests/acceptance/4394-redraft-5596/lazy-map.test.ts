import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { Drive, cleanup, launch, must, nodesOf, requireMacos } from '../124/helpers.ts';
import { CJK_FILE, EMOJI_FILE, FIXTURES, REPO, blocked, face, lookFace, mappedFaces } from './helpers.ts';

afterEach(cleanup, 60_000);

const LATIN = join(FIXTURES, 'card-latin.events.jsonl');
const CHINESE = join(REPO, 'tests', 'acceptance', '1550', 'fixtures', 'card-chinese.events.jsonl');
const ARABIC = join(REPO, 'tests', 'acceptance', '1550', 'fixtures', 'card-arabic.events.jsonl');

async function openCard(drive: Drive, fixture: string): Promise<void> {
  const created = readFileSync(fixture, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).event).find((e) => e.kind === 'ask.created');
  if (!created) blocked(`${fixture} holds no ask`);
  const question = created.data.question as string;
  const option = created.data.options.at(-1).label as string;
  const replica = await launch(drive, { from: 'fixture', fixture, clock: 'virtual', size: [560, 760], scale: 2 });
  const seen = await must(drive, { call: 'see', replica, see: { scope: 'window', include: ['roles', 'names', 'bounds'] } });
  const nodes = nodesOf(seen.snapshot);
  const cardOpen = nodes.some((n) => n.role === 'button' && n.name === option);
  const row = nodes.find((n) => n.role === 'button' && n.name?.includes(question.slice(0, 20)));
  if (!cardOpen && !row) blocked(`Needs you shows no row for the ask in ${fixture}; its buttons: ${JSON.stringify(nodes.filter((n) => n.role === 'button').map((n) => n.name)).slice(0, 1500)}`);
  if (!cardOpen && row) await must(drive, { call: 'act', replica, locator: { role: row.role, name: row.name }, act: { kind: 'click' } });
  await must(drive, { call: 'wait_for', replica, locator: { role: 'button', name: option }, wait_for: { state: 'visible' } });
  await must(drive, { call: 'screenshot', replica, screenshot: { target: 'window' } });
}

it('#4394.eecbd220 a Latin-only session of the app maps no byte of NotoSansSC-Regular.otf or NotoEmoji-Regular.ttf, and opening a Chinese or an Arabic card maps its fallback face', async () => {
  requireMacos();
  const body = lookFace('body');
  const cjk = lookFace('cjk');
  const arabic = lookFace('arabic');
  const unmapped = [face(CJK_FILE).file, face(EMOJI_FILE).file];
  const first = await Drive.start();
  try {
    await openCard(first, LATIN);
    const latin = mappedFaces(first.pid);
    console.log(`READING Latin-only session maps ${latin.join(', ') || 'no bundled face'}`);
    if (!latin.includes(body.file)) blocked(`the memory map shows no ${body.file} in a session that drew Latin text, so it can't show a face unmapped`);
    expect(latin.filter((f) => unmapped.includes(f)), 'the Latin-only session maps none of these faces').toEqual([]);
    await must(first, { call: 'close' });
    await openCard(first, CHINESE);
    expect(mappedFaces(first.pid), 'opening the Chinese card maps its fallback face').toContain(cjk.file);
  } finally {
    await first.stop();
  }
  const second = await Drive.start();
  try {
    await openCard(second, ARABIC);
    expect(mappedFaces(second.pid), 'opening the Arabic card maps its fallback face').toContain(arabic.file);
  } finally {
    await second.stop();
  }
}, 3_600_000);
