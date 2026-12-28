import { eventsOf, jobsOf, READ_BOUND_MS, sleep, waitFor, type Hub, type Stage } from '../1567/helpers.ts';

const RECHECK_MS = 2_000;

async function readJobsWithoutTheirReadingEnd(hub: Hub, before: ReadonlySet<string>): Promise<string[]> {
  const recorded = new Set((await eventsOf(hub)).filter((e) => e.kind === 'reading.finished').flatMap((e) => (Array.isArray(e.data?.runs) ? e.data.runs.map(String) : [])));
  return (await jobsOf(hub)).filter((j) => j.kind === 'read' && !before.has(j.job) && !recorded.has(j.job)).map((j) => j.job);
}
export async function readingsRecorded(hub: Hub, before: ReadonlySet<string>, ms = READ_BOUND_MS): Promise<boolean> {
  const over = async (): Promise<true | undefined> => {
    if ((await readJobsWithoutTheirReadingEnd(hub, before)).length) return undefined;
    await sleep(RECHECK_MS);
    return (await readJobsWithoutTheirReadingEnd(hub, before)).length ? undefined : true;
  };
  return (await waitFor(over, ms)) === true;
}
export async function readAfterTenRecorded(st: Stage, before: ReadonlySet<string>, ms = READ_BOUND_MS): Promise<boolean> {
  const started = await waitFor(async () => ((await jobsOf(st.hub)).some((j) => j.kind === 'read' && !before.has(j.job)) ? true : undefined), ms);
  if (!started) return false;
  return readingsRecorded(st.hub, before, ms);
}
