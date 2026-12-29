import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { control, DEEP_HOOK } from '../29/h-d.ts';
import { MIN, shown, waitUntil, World, type AgentPlan, type Launch } from '../1332/helpers.ts';

export const CRITERION = {
  back: '#6357.5b533588 The agent goes back to a covered version. The first issue starts at the next try, as attempt 1, and the wait is 10 s again after that',
  other: "#6357.91c0c3d7 With two approved agents, one on a version its facts don't cover, the issues whose turn is the other agent's start as they do today",
} as const;
export const ISSUES = [100, 101, 102] as const;
export const UNCOVERED = '99.0.0';
export const SECOND = 1000;
const STEP = 8 * SECOND;
const HANG: AgentPlan = { launches: ['hang'] };

export function need<T>(value: T | undefined, why: string): T {
  if (value === undefined) throw Error(`BLOCKED: ${why}`);
  return value;
}

export interface Try { version: string; at: number }
export class PlayedVersion {
  private readonly covered: string;
  private readonly versionFile: string;
  private readonly triesFile: string;
  constructor(w: World, agent: 'claude' | 'codex') {
    this.versionFile = join(w.agents, `version-${agent}`);
    this.triesFile = join(w.agents, `tries-${agent}.jsonl`);
    const program = join(w.bin, agent);
    const source = readFileSync(program, 'utf8');
    const line = need(/^const VERSION = "([^"]+)";$/m.exec(source) ?? undefined, `#1332's played ${agent} no longer names its version on a line of its own`);
    this.covered = line[1]!;
    this.goBack();
    writeFileSync(program, source.replace(line[0], () => [
      `const VERSION = readFileSync(${JSON.stringify(this.versionFile)}, 'utf8');`,
      `if (process.argv.includes('--version')) appendFileSync(${JSON.stringify(this.triesFile)}, JSON.stringify({ version: VERSION, at: Date.now() }) + '\\n');`,
    ].join('\n')));
  }
  private set(version: string): void {
    writeFileSync(`${this.versionFile}.next`, version);
    renameSync(`${this.versionFile}.next`, this.versionFile);
  }
  goBack(): void { this.set(this.covered); }
  leaveFacts(): void { this.set(UNCOVERED); }
  tries(): Try[] {
    if (!existsSync(this.triesFile)) return [];
    return readFileSync(this.triesFile, 'utf8').split('\n').slice(0, -1).map((l) => JSON.parse(l) as Try);
  }
}

export class SteppedClock {
  private readonly steps: { at: number; ms: number }[] = [];
  constructor(private readonly w: World) {}
  async step(ms = STEP): Promise<void> {
    const at = Date.now();
    await control(this.w.hub, 'test.clock', { advance_ms: ms });
    this.steps.push({ at, ms });
  }
  hubTime(at: number): number { return this.steps.filter((s) => s.at <= at).reduce((time, s) => time + s.ms, at); }
  async stepUntil<T>(probe: () => T | undefined, ms: number): Promise<T | undefined> {
    for (let stepped = 0; stepped < ms; stepped += STEP) {
      const seen = probe();
      if (seen !== undefined) return seen;
      await this.step();
      await waitUntil(probe, SECOND, 100);
    }
    return waitUntil(probe, MIN, 100);
  }
}

export interface Scene { w: World; clock: SteppedClock; claude: PlayedVersion; codex: PlayedVersion }
export async function open(): Promise<Scene> {
  if (!existsSync(join(dirname(DEEP_HOOK), 'deep-evidence'))) throw Error('BLOCKED: deep-evidence (cargo build --locked -p deep-evidence) is not built beside deep-hook');
  const w = await World.open({ issues: ISSUES.map(() => ({})), plan: Object.fromEntries(ISSUES.map((n) => [n, HANG])) });
  const claude = new PlayedVersion(w, 'claude');
  const codex = new PlayedVersion(w, 'codex');
  const env = w.env();
  w.env = () => ({ ...env, DEEP_HUB_TEST_CLOCK_STEPS: '1' });
  await w.restartHub();
  return { w, clock: new SteppedClock(w), claude, codex };
}
export async function ask(w: World, scope: string): Promise<() => Promise<void>> {
  const asked = await w.run(scope);
  if (asked.code !== 0) throw Error(`BLOCKED: deep work "${scope}" raised no approval: ${shown(asked)}`);
  return async () => { await w.approve(asked); };
}

export interface Started { issue: number; attempt: number; agent: string }
export async function startedAttempts(w: World): Promise<Started[]> {
  return (await w.events()).filter((e) => e.kind === 'work.attempt' && e.data.step === 'started')
    .map((e) => ({ issue: Number(e.data.issue), attempt: Number(e.data.attempt), agent: String(e.data.agent) }));
}
export async function hanging(w: World, launch: Launch): Promise<Launch> {
  return need(await waitUntil(() => w.launches().find((l) => l.pid === launch.pid && l.hanging), 5 * MIN), `the played agent on #${launch.issue} never got into its turn`);
}
export async function rowText(w: World, issue: number): Promise<string> {
  const { ran, rows } = await w.show();
  return rows.get(issue)?.text ?? `missing: ${shown(ran)}`;
}
