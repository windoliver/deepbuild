import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as readings from '../../../packages/readings/src/index.ts';

export type Cap = 'turns' | 'tokens' | 'wall' | 'spend';
export type Caps = { turns: number; tokens: number; wall: number; spend: number };
export type Turn = { n: number; agent: string; version: string; model: string; effort: string; said: string };
export type Session = {
  session: string;
  adapter: string;
  date: string;
  caps: Caps;
  turns: Turn[];
  checks: { check: string; passed: boolean }[];
  stoppedBy: Cap | null;
};
export type Qualification = { id: string; sessions: Session[] };
export type Build = { session: string; passed: boolean; capped: Cap | 'none'; mixed: boolean };
export type Row = {
  adapter: string;
  agent: string;
  version: string;
  model: string;
  effort: string;
  caps: Caps;
  date: string;
  builds: Build[];
  k: number;
  n: number;
  interval: [number, number];
  status: 'met' | 'not met' | 'BLOCKED';
  ask: string | null;
};
export type Tally = { qualification: string; rows: Row[]; mixed: Build[] };

type Surface = {
  tally: (q: Qualification) => Tally;
  checkTally: (q: Qualification, t: Tally) => string[];
  readingSentence: (row: Row, where: 'page' | 'hand-off') => string;
  checkSentence: (text: string, row: Row) => string[];
};

const surface = readings as unknown as Partial<Surface>;

const need = <K extends keyof Surface>(name: K): Surface[K] => {
  const fn = surface[name];
  if (typeof fn !== 'function') throw new Error(`packages/readings/src/index.ts exports no ${name}`);
  return fn as Surface[K];
};

export const tally = (q: Qualification): Tally => need('tally')(q);
export const checkTally = (q: Qualification, t: Tally): string[] => need('checkTally')(q, t);
export const readingSentence = (row: Row, where: 'page' | 'hand-off'): string => need('readingSentence')(row, where);
export const checkSentence = (text: string, row: Row): string[] => need('checkSentence')(text, row);

export const AGENT = 'scripted-cli';
export const VERSION = '0.4.2';
export const ADAPTER = 'scripted';
export const MODEL = 'alpha-7';
export const OTHER_MODEL = 'beta-3';
export const EFFORT = 'high';
export const OTHER_EFFORT = 'low';
export const DATE = '2026-12-10';
export const CAPS: Caps = { turns: 10, tokens: 400_000, wall: 3_600, spend: 20 };

type Plan = { model?: string; effort?: string; passed?: boolean; stoppedBy?: Cap | null; turns?: number; changeAt?: { turn: number; effort?: string; model?: string }; lastSaid?: string };

export function session(id: string, plan: Plan = {}): Session {
  const count = plan.turns ?? 3;
  const turns: Turn[] = Array.from({ length: count }, (_, i) => {
    const n = i + 1;
    const changed = plan.changeAt && n >= plan.changeAt.turn;
    return {
      n,
      agent: AGENT,
      version: VERSION,
      model: changed && plan.changeAt?.model ? plan.changeAt.model : plan.model ?? MODEL,
      effort: changed && plan.changeAt?.effort ? plan.changeAt.effort : plan.effort ?? EFFORT,
      said: n === count && plan.lastSaid ? plan.lastSaid : `Turn ${n}: the crawler builds and its checks run.`,
    };
  });
  return {
    session: id,
    adapter: ADAPTER,
    date: DATE,
    caps: { ...CAPS },
    turns,
    checks: [
      { check: 'build', passed: true },
      { check: 'playtest', passed: plan.passed ?? true },
    ],
    stoppedBy: plan.stoppedBy ?? null,
  };
}

export const rowOf = (t: Tally, model: string, effort = EFFORT): Row => {
  const row = t.rows.find((r) => r.model === model && r.effort === effort);
  if (!row) throw new Error(`no row for ${model} at ${effort} in ${JSON.stringify(t.rows.map((r) => [r.model, r.effort]))}`);
  return row;
};

export const clone = <T>(value: T): T => structuredClone(value);

export const ids = (row: Row): string[] => row.builds.map((b) => b.session).sort();

export type CrawlerFixture = { qualification: Qualification; before: { k: number; n: number } };

export const CRAWLER_FIXTURE = 'packages/readings/fixtures/crawler-qualification.json';

export function crawlerFixture(): CrawlerFixture {
  const path = fileURLToPath(new URL(`../../../${CRAWLER_FIXTURE}`, import.meta.url));
  return JSON.parse(readFileSync(path, 'utf8')) as CrawlerFixture;
}
