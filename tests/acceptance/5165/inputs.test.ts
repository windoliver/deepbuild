import { test } from 'vitest';
import { ACCENTED, approveMatching, control, MIN, must, named, openShop, passOf, plantListed, proof, SAME_ON_BOTH, type Line, type Shop } from './helpers.ts';

const PROPOSES = [ACCENTED, SAME_ON_BOTH];
const PLANT = 'difference-reads-transcript';
const LAST_WORDS = 'its pull request is open.';

const differenceJobs = async ({ w }: Shop): Promise<Line[]> => (await w.events()).filter((e) => e.kind === 'job.recorded' && e.data.kind === 'difference').map((e) => ({ v: e.v, ...e.data }));

async function givenTo({ w }: Shop, job: string): Promise<string> {
  const { stdout } = await control(w.hub, 'job.output', { job });
  const given = String(stdout).split('\n').flatMap((line): Line[] => { try { return [JSON.parse(line) as Line]; } catch { return []; } }).find((line) => line.subtype === 'given');
  must(given !== undefined, `${job} ran the played headless claude, which reports what it was given: ${String(stdout).slice(-1500)}`);
  return [given.prompt, ...(given.argv as string[]), ...(given.files as string[])].join('\n');
}

test(named(4), async () => {
  const shop = await openShop({ proposes: PROPOSES });
  const run = await passOf(shop.w, await approveMatching(shop, '#100'));
  const jobs = await differenceJobs(shop);
  proof('the recorded jobs', jobs);
  const [head] = (await shop.w.git(shop.w.work, 'ls-remote', 'origin', 'refs/heads/main')).split('\t');
  const inputs = [{ kind: 'result', ref: head }, { kind: 'reference', ref: shop.reference.handle }];
  const recorded = ((jobs[0]?.inputs ?? []) as Line[]).map(({ kind, ref }) => ({ kind, ref }));
  must(jobs.length === 1 && jobs[0]!.v === 2 && jobs[0]!.job === run.differences.job && recorded.length === 2 && inputs.every((want) => recorded.some((got) => got.kind === want.kind && got.ref === want.ref)), `one job.recorded@2 of kind difference, the page's ${run.differences.job}, names exactly the inputs ${JSON.stringify(inputs)}: ${JSON.stringify(jobs)}`);
  const given = await givenTo(shop, String(jobs[0]!.job));
  const sessions = shop.w.launches().map((l) => l.session);
  const leaks = [...given.matchAll(/\bsession:[0-9A-Za-z]+/g)].map(([handle]) => handle).concat(sessions.filter((s) => given.includes(s)), ['.claude/projects', LAST_WORDS].filter((s) => given.includes(s)));
  must(sessions.length > 0 && leaks.length === 0, `the job's prompt, arguments and folder name nothing of the ${sessions.length} attempt sessions' transcripts: ${leaks.join(', ')}`);

  must(plantListed(PLANT), `packages/hub/src/plant.ts lists no planted hub ${PLANT}`);
  const planted = await openShop({ proposes: PROPOSES, plant: PLANT });
  const plantedRun = await passOf(planted.w, await approveMatching(planted, '#100'));
  const submitted = await differenceJobs(planted);
  must(submitted.length === 0 && plantedRun.differences.job === null && (plantedRun.differences?.proposed ?? []).length === 0, `a job handed a transcript's handle is refused before it is recorded, and nothing is proposed: ${JSON.stringify({ submitted, differences: plantedRun.differences })}`);
  must(/\bsession:[0-9A-Za-z]+/.test(String(plantedRun.differences.refused)), `the page's refused names the transcript handle the job was handed: ${plantedRun.differences.refused}`);
}, 150 * MIN);
