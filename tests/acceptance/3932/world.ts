import { GateRunner, type ClaimCheck, type GateOptions } from '../../../packages/hub/src/gate-runner.ts';

export const TAG = '#3932.1bedaf51';
export const JOURNEY = 'journey';

export interface World {
  gate: GateRunner;
  started: string[];
  stop(session: string, snapshot: string): Promise<string>;
  running(session: string, snapshot: string): Promise<string>;
  end(snapshot: string): Promise<string>;
}

export function world(): World {
  const started: string[] = [];
  const outcomes = new Map<string, { ended: Promise<string>; end: () => void }>();
  const snapshots = new Map<string, string>();
  const host = { taken: 0, claims: 0, started: (_snapshot: string): void => undefined };
  const checkouts = {
    budget: () => ({ since: 0 }),
    snapshot: async (cwd: string) => ({ commit: snapshots.get(cwd)!, tree: `tree:${snapshots.get(cwd)!}`, wrote: true }),
    checkout: async ({ commit }: { commit: string }) => ({ dir: `/x/${commit}`, commit }),
    ended: async () => undefined,
  };
  const options: GateOptions = {
    raw: async () => [],
    now: () => 0,
    append: async () => undefined,
    core: {} as GateOptions['core'],
    start: async (r) => {
      host.taken += 1;
      started.push(r.commit);
      let end = (): void => undefined;
      const ended = new Promise<string>((done) => { end = () => done('passed'); });
      outcomes.set(`run:${r.commit}`, { ended, end });
      host.started(r.commit);
      return `run:${r.commit}`;
    },
    ended: (run) => outcomes.get(run)!.ended,
    slots: () => ({ free: 2 - host.taken, slow: 1 }),
    budget_ms: 0,
    hold_ms: 0,
    checkouts: () => checkouts as unknown as ReturnType<GateOptions['checkouts']>,
    invalid: async () => undefined,
    stopping: () => false,
    stoodIn: async () => undefined,
  };
  const gate = new GateRunner(options);
  const check: ClaimCheck = { check: JOURNEY, approved: 'a', command: "sh 'journey'", covers: ['R1'], depth: 'journey', on_base: 'passes', asserts: [], expected_ms: 300_000 };
  const nextStart = (): Promise<string> => new Promise<string>((done) => { host.started = done; });
  const stop = async (session: string, snapshot: string): Promise<string> => {
    host.claims += 1;
    const claim = `claim:${String(host.claims).padStart(6, '0')}`;
    snapshots.set(`/w/${session}`, snapshot);
    await gate.stop({ session, claim, task: `task:${session}`, cwd: `/w/${session}`, base: 'b', requirements: [], checks: [check], stopAt: 0 });
    await gate.turnEnded(claim);
    return claim;
  };
  const running = async (session: string, snapshot: string): Promise<string> => {
    const start = nextStart();
    const claim = await stop(session, snapshot);
    await start;
    return claim;
  };
  const end = async (snapshot: string): Promise<string> => {
    const run = outcomes.get(`run:${snapshot}`);
    if (!run) throw Error(`no run on ${snapshot} is going; started so far: ${started.join(' ')}`);
    const start = nextStart();
    host.taken -= 1;
    run.end();
    return start;
  };
  return { gate, started, stop, running, end };
}
