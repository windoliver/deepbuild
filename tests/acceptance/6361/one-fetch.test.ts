import { test } from 'vitest';
import { CRITERION, gated, MIN, must, openRun, pushAhead, SECOND, waitUntil } from './helpers.ts';

const THREE = 'work through #100, #101 and #102 with Claude Code, three at a time';

test(CRITERION[3], async () => {
  const { run, w, door } = await openRun({ issues: 3, scope: THREE, plan: gated(100, 101, 102) });
  await pushAhead(w, 'ahead');
  await run.approve();
  const starts = await waitUntil(async () => {
    const found = (await w.events()).filter((e) => e.kind === 'start.started');
    return found.length >= 3 ? found : undefined;
  }, 10 * MIN);
  must(starts !== undefined, `#100, #101 and #102 never all started: ${(await w.events()).filter((e) => e.kind === 'start.started').map((e) => `#${String(e.data.issue)}`).join(', ') || 'none'} did`);
  const fetched = door.fetches();
  must(fetched.length === 1, `three starts cost ${fetched.length} fetches by the forge's log, not one: ${door.shown()}`);

  const before = door.uploadPack().length;
  await run.stepToNextForgeRead(6 * MIN);
  await run.stepToNextForgeRead(30 * SECOND);
  const later = door.uploadPack().slice(before);
  must(later.length === 0, `passes that started nothing fetched by the forge's log: ${door.shown(later)}`);
}, 30 * MIN);
