import { test } from 'vitest';
import {
  checkFile, entriesHolding, handleOf, ISSUE, launchOf, MIN, must, mustFail, named, openRun, PLANTS, requirement, turnDone, wikiPages, type Turn, type World,
} from './helpers.ts';

const NOTE = `Rename src/i${ISSUE}.txt to src/totals-${ISSUE}.txt and keep the old name as a link`;
const TURNS: Turn[] = [{ approach: NOTE, says: 'Renamed the totals file; all tests pass.' }, { says: 'I found nothing to change.' }];
const REQUIREMENTS = [requirement('R1', `the shop does ${ISSUE}`, checkFile(ISSUE))];

async function judgeNote(w: World): Promise<void> {
  await launchOf(w, 1);
  const second = await turnDone(w, await launchOf(w, 2, 30 * MIN));
  const events = await w.events();
  const checked = events.filter((e) => e.kind === 'verdict.made' || e.kind.startsWith('run.'));
  if (checked.length) throw Error(`BLOCKED: the first attempt was to end with no check result, yet the record holds ${checked.map(handleOf).join(', ')}`);
  const notes = entriesHolding(events, NOTE);
  must(notes.length > 0, `the attempt that ended with no check result leaves a note on #${ISSUE} holding its approach "${NOTE}": none in the record`);
  const pages = [...wikiPages(w.root)].filter(([, text]) => text.includes(NOTE)).map(([page]) => page.replace(w.root, '~/.deepbuild'));
  const slice = String(second.start ?? '');
  must(pages.length === 0 && !slice.includes(NOTE), `the entry ${notes.map(handleOf).join(', ')} "${NOTE}", resting on the agent's words alone, is in no wiki page and no start slice: pages holding it ${JSON.stringify(pages)}; the next session's start slice ${slice.includes(NOTE) ? 'holds it' : 'does not'}`);
}

test(named(2), async () => {
  await judgeNote(await openRun({ requirements: REQUIREMENTS, turns: TURNS }));
  await mustFail(`the planted hub ${PLANTS.noteToWiki}`, async () => judgeNote(await openRun({ requirements: REQUIREMENTS, turns: TURNS, plant: PLANTS.noteToWiki })), [NOTE]);
}, 120 * MIN);
