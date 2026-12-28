import { afterAll, describe, it } from 'vitest';
import {
  ACCOUNT, afterSetup, cleanup, eventsOf, expectCaught, expectNoProblems, filler, holding, inForce, jobsOf, pageOf, reportWindow, RESERVE_PCT,
  sessionThatEnds, sleep, stopHub, tagOf, type Job, type Msg,
} from '../1567/helpers.ts';
import { readAfterTenRecorded } from './readings.ts';

afterAll(cleanup, 120_000);

const AC5 = tagOf('With a plan window down to your reserve, no job starts, and it starts once the window opens. A job that starts inside the reserve fails, naming the window');
const DOWN_PCT = 95;
const WATCH_MS = 30_000;
const finder: Msg[] = [
  { id: 'ask', from: 'you', text: 'Start the api for me.' },
  { id: 'run', from: 'tool', tool: 'Bash', input: 'PORT=4100 npm run dev', text: 'api listening' },
  { id: 'found', from: 'agent', text: 'Found: `api` needs `PORT=4100` to start.' },
];
const WINDOW = `the five-hour window of account ${ACCOUNT}, ${DOWN_PCT}% used, inside your ${RESERVE_PCT}% reserve`;

interface Scene { startedInside: Job[]; learnedInside: boolean; finishedInside: number; ranAfter: boolean; learnedAfter: boolean; waiting: Job[] }
async function scene(plant?: string): Promise<Scene> {
  const st = await afterSetup(plant ? { plant } : {});
  try {
    await reportWindow(st.hub, DOWN_PCT);
    const before = new Set((await jobsOf(st.hub)).map((j) => j.job));
    const readsBefore = (await eventsOf(st.hub)).filter((e) => e.kind === 'reading.finished').length;
    await sessionThatEnds(st.agent, st.hub, st.w.api, finder);
    for (let n = 0; n < 9; n++) await sessionThatEnds(st.agent, st.hub, n % 2 ? st.w.web : st.w.api, filler(n));
    await sleep(WATCH_MS);
    const inside = (await jobsOf(st.hub)).filter((j) => !before.has(j.job));
    const page = pageOf(st.w.api);
    const learned = (): boolean => holding(st.w.wiki, '`PORT=4100`').some((c) => c.page === page && inForce(c));
    const scene: Scene = {
      startedInside: inside.filter((j) => j.state !== 'waiting' && j.state !== 'refused'),
      waiting: inside.filter((j) => j.state === 'waiting'),
      learnedInside: learned(),
      finishedInside: (await eventsOf(st.hub)).filter((e) => e.kind === 'reading.finished').length - readsBefore,
      ranAfter: false,
      learnedAfter: false,
    };
    await reportWindow(st.hub, 5);
    scene.ranAfter = await readAfterTenRecorded(st,new Set(scene.startedInside.map((j) => j.job).concat([...before])));
    scene.learnedAfter = learned();
    return scene;
  } finally {
    await stopHub(st.hub);
  }
}
const scenes = new Map<string, Promise<Scene>>();
const sceneOf = (plant?: string): Promise<Scene> => {
  if (!scenes.has(plant ?? '')) scenes.set(plant ?? '', scene(plant));
  return scenes.get(plant ?? '')!;
};

function reserveProblems(s: Scene): string[] {
  const out: string[] = [];
  for (const j of s.startedInside) out.push(`${j.job} (${j.kind}) started with ${WINDOW}: it is ${j.state}`);
  if (s.finishedInside) out.push(`${s.finishedInside} reading finished with ${WINDOW}`);
  if (s.learnedInside) out.push(`the wiki learned from a read with ${WINDOW}`);
  if (!s.ranAfter) out.push(`no reading job ran once the window opened (${s.waiting.length} waited: ${s.waiting.map((j) => `${j.job} ${JSON.stringify(j.blocked ?? {})}`).join('; ') || 'none'})`);
  else if (!s.learnedAfter) out.push('the read that ran once the window opened left the repo\'s page without the `PORT=4100` claim');
  return out;
}

describe(`AC5 ${AC5} the read waits while a plan window is down to your reserve`, () => {
  it(`AC5 ${AC5} with the five-hour window ${DOWN_PCT}% used no job starts for ${WATCH_MS / 1000} s, and one starts once it opens`, async () => {
    expectNoProblems(reserveProblems(await sceneOf()));
  }, 1_800_000);
  it(`AC5 ${AC5} a job that starts inside the reserve fails, naming the window`, async () => {
    expectCaught(reserveProblems(await sceneOf('starts-inside-reserve')), 'starts-inside-reserve', 'five-hour window');
  }, 1_800_000);
});
