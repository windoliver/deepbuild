import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { budgetsText, budgetsTextAt } from '../../../scripts/budget-tasks.mjs';
import {
  FOLDER_LIMIT_BYTES, HEIGHT, ID, LEAST_EDGES, PLAYER_LIMIT_BYTES, RATE, REPO, STATES, WIDTH, benchmark, buildRelease, exportWalkthrough, filesUnder, scratchDir, short,
} from './helpers.ts';

interface Task { id: string; command?: unknown; criteria?: unknown }

let scratch = '';

afterAll(() => {
  if (scratch) rmSync(scratch, { recursive: true, force: true });
});

describe(`${ID} the walkthrough's budgets: its export compared with the merge base, its size and its player's`, () => {
  it(`${ID} the perf lane times the playable page's export under a task naming this criterion, and the budgets are valid against the merge base's`, async () => {
    const { validateBudgets } = await benchmark();
    const current = JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json'))) as { tasks: Task[] };
    const named = current.tasks.filter((t) => Array.isArray(t.criteria) && t.criteria.includes(ID));
    expect(named.map((t) => t.id), `benchmarks/budgets.json has a task whose criteria name ${ID}: ${short(current.tasks.map((t) => [t.id, t.criteria]))}`).not.toEqual([]);
    const base = execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' }).trim();
    expect(() => validateBudgets(current, JSON.parse(budgetsTextAt(REPO, base)))).not.toThrow();
  },
  // deadline: reading the budgets and the merge base's with git
  60_000);

  it(`${ID} the 24-state walkthrough exported at 1080p30 writes a page folder under 250 MB whose player is under 100 KB`, async () => {
    scratch = scratchDir('sizes');
    const built = await buildRelease(scratch);
    if ('error' in built) throw Error(`BLOCKED: ${built.error}`);
    const page = exportWalkthrough(built.bin, scratch);
    const files = filesUnder(page.out);
    const folder = files.reduce((sum, f) => sum + f.bytes, 0);
    const player = files.filter((f) => f.path.split('/')[0] === 'player');
    const playerBytes = player.reduce((sum, f) => sum + f.bytes, 0);
    const told = `states ${String(page.receipt['states'])}, edges ${String(page.receipt['edges'])}, frame rate ${short(page.receipt['frame_rate'])}, folder ${folder} bytes, player ${short(player)}, export ${page.wallS.toFixed(1)} s`;
    console.log(`${ID} ${WIDTH} × ${HEIGHT}: ${told}`);
    expect(page.receipt['states'], `the walkthrough has ${STATES} states: ${told}`).toBe(STATES);
    expect(page.receipt['edges'], `the walkthrough has at least ${LEAST_EDGES} edges: ${told}`).toBeGreaterThanOrEqual(LEAST_EDGES);
    expect(page.receipt['frame_rate'], told).toEqual(RATE);
    expect(player.length, `the page holds its player: ${told}`).toBeGreaterThan(0);
    expect(folder, `the page folder is under ${FOLDER_LIMIT_BYTES} bytes: ${told}`).toBeLessThan(FOLDER_LIMIT_BYTES);
    expect(playerBytes, `the player is under ${PLAYER_LIMIT_BYTES} bytes: ${told}`).toBeLessThan(PLAYER_LIMIT_BYTES);
  },
  // deadline: the release build of deep-show, waiting at most 15 minutes for the throttle's build grant, then one export of the walkthrough at 1080p30, budgeted at 4 minutes on a reference Mac
  1_500_000);
});
