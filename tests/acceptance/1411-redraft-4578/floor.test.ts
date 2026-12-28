import { describe, expect, it } from 'vitest';
import { mustFail, tokensIn } from '../1016/helpers.ts';
import { AC3, CORES, entriesRepo, fullAtNormal, heldBack, joinedPool, pressed, sleep, startBuild, timeline, World, type Phase } from '../1411/helpers.ts';

const TAIL = 10;
const FINISH_MS = 120_000;
const IDLE_MS = 3000;

interface Seen { w: World; critical: Phase; exit?: number | null; idle: { ms: number; pool: number }[] }

async function buildLetGoAtCritical(plant?: string): Promise<Seen> {
  const w = new World({ cores: CORES, ...(plant ? { plant } : {}) });
  await w.startHub();
  try {
    const repo = entriesRepo(w);
    const pool = `${w.root}/jobserver`;
    const t0 = Date.now();
    const { build, full } = await startBuild(w, repo, { DH1411_TAIL: String(TAIL) });
    joinedPool(w, build);
    fullAtNormal(w, full);
    const critical = await pressed(w, 'critical', 3000);
    const goAt = Date.now();
    w.go('build');
    const end = await Promise.race([build.done, sleep(FINISH_MS).then(() => undefined)]);
    const idle: { ms: number; pool: number }[] = [];
    if (end) {
      const t1 = Date.now();
      while (Date.now() - t1 <= IDLE_MS) {
        idle.push({ ms: Date.now() - t1, pool: tokensIn(pool) });
        await sleep(200);
      }
    }
    console.log(`AC3 ${plant ?? 'as built'}: tokens out over time (level in brackets): ${timeline(w, t0, goAt)} at critical: ${end ? `exit ${end.code} after its last ${TAIL} jobs` : `still running after ${FINISH_MS} ms`}; then, critical, no build running, the pool's pipe ${pool} held: ${idle.map((x) => `+${x.ms} ms ${x.pool}`).join(', ') || 'not read'}`);
    return { w, critical, ...(end ? { exit: end.code } : {}), idle };
  } finally {
    w.setLevel('normal');
    await w.stopHub();
  }
}

function poolNeverEmptyAfterBuildFinishes(s: Seen): void {
  heldBack(s.w, s.critical, 'a "held-back pool" needs the pool held back at critical first: ');
  expect(s.exit, `a running build always finishes: let go at \`critical\`, the build must run its last ${TAIL} jobs and exit 0 within ${FINISH_MS / 1000} s, the level still critical: ${s.exit === undefined ? 'it was still running' : `it exited ${s.exit}`}`).toBe(0);
  expect(s.idle.length, 'the pool\'s pipe must be read once the build has ended').toBeGreaterThan(0);
  const empty = s.idle.find((x) => x.pool === 0);
  if (empty) expect.fail(`a held-back pool never reaches 0 tokens: at \`critical\`, with the build ended, the pool's pipe <hub folder>/jobserver held 0 tokens ${empty.ms} ms after its \`deep lease\` exited (reads: ${s.idle.map((x) => x.pool).join(', ')})`);
}

describe(`${AC3} a held-back pool keeps a token in its pipe, so a running build finishes (blind redraft for #4578)`, () => {
  it(`${AC3} a held-back pool never reaches 0 tokens, so a running build always finishes`, async () => {
    poolNeverEmptyAfterBuildFinishes(await buildLetGoAtCritical());
  }, 600_000);

  it(`${AC3} (wrong program) a pool that holds back every token at critical (DEEP_HUB_PLANT=holds-back-every-token) leaves its pipe empty once the build ends, and fails`, async () => {
    const s = await buildLetGoAtCritical('holds-back-every-token');
    await mustFail('holds-back-every-token', () => poolNeverEmptyAfterBuildFinishes(s), ['never reaches 0 tokens']);
  }, 600_000);
});
