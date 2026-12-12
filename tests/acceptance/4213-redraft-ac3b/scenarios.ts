import { DOC, PANELS } from '../393/helpers.ts';
import { FIGURE, FIGURE_SIZE } from '../806/helpers.ts';
import { ENTRIES_384, ENTRIES_393 } from '../806/scenarios.ts';
import type { JsonObject } from './core.ts';
import { playSixteenSessions } from './script.ts';

export interface Run {
  name: string;
  assets: Buffer[];
  play(send: (line: JsonObject) => Promise<JsonObject>, evidence: string): Promise<void>;
}

const READS_AT = ['deep_query', 'geometry', 'fn', 'deep_kinds'];

export function linesOf(scenario: JsonObject): JsonObject[] {
  const { calls, clock: _clock, ...world } = scenario;
  if (!Array.isArray(calls) || !calls.length) throw Error('BLOCKED: a scenario with no calls');
  return [{ world }, ...calls.map((c) => {
    const { at, arrives: _arrives, ...call } = c as JsonObject;
    return { call: READS_AT.includes(String(call['call'])) && at !== undefined ? { ...call, at } : call };
  })];
}

const scenarioRun = (name: string, build: (evidence: string) => JsonObject, assets: Buffer[]): Run => ({
  name, assets,
  play: async (send, evidence) => { for (const line of linesOf(build(evidence))) await send(line); },
});

const CLAUDE = { id: '0a804213-0000-4000-8000-000000000001', name: 'Claude Code: login fix' };
const CODEX = { id: '0a804213-0000-4000-8000-000000000002', name: 'Codex: release notes' };
const live = (...list: { id: string; name: string }[]): JsonObject => Object.fromEntries(list.map((s) => [s.id, { thread: s.id, name: s.name, process: { pid: 0, start: 0 } }]));
const showFigure = (session: string, doc: string, document: JsonObject): JsonObject => ({ call: 'deep_show', session, doc, t: '0s', size: FIGURE_SIZE, include: ['issues', 'pixels'], document });
const buildBarAt = (w: number): JsonObject => {
  const figure = JSON.parse(JSON.stringify(FIGURE)) as JsonObject;
  (((figure['items'] as JsonObject)['bar-build'] as JsonObject)['params'] as JsonObject)['box'] = [16, 60, w, 16];
  return figure;
};

const twoFigures: Run = {
  name: '#806 AC2: a Claude Code and a Codex session each show the six-item figure on one panel, then each shows it again, Claude Code\'s with its build bar moved',
  assets: [],
  play: async (send) => {
    await send({ world: { sessions: live(CLAUDE, CODEX), record: {}, panels: PANELS, docs: { [DOC.a]: { panel: 'main' }, [DOC.b]: { panel: 'main' } } } });
    await send({ call: showFigure(CLAUDE.id, DOC.a, FIGURE) });
    await send({ call: showFigure(CODEX.id, DOC.b, FIGURE) });
    await send({ call: showFigure(CLAUDE.id, DOC.a, buildBarAt(280)) });
    await send({ call: showFigure(CODEX.id, DOC.b, FIGURE) });
    await send({ call: { call: 'render_back', session: CLAUDE.id, doc: DOC.a, t: 0, rev: 1, size: FIGURE_SIZE } });
    await send({ call: showFigure(CLAUDE.id, DOC.a, buildBarAt(120)) });
  },
};

export const SUITE_806: Run[] = [
  ...Object.entries(ENTRIES_393).map(([key, e]) => scenarioRun(`${e.from} as #806 plays it (${key}: ${e.about})`, e.build, e.assets)),
  ...Object.entries(ENTRIES_384).map(([key, e]) => scenarioRun(`${e.from} as #806 plays it (${key}: ${e.about})`, e.build, e.assets)),
  twoFigures,
];

const KINDS = ['revision', 'patch', 'check', 'render_back_2d', 'render_back_3d'];

const sixteenSessions = (name: string, seeded: boolean): Run => ({
  name,
  assets: [],
  play: async (send) => {
    const sent = await playSixteenSessions(send, seeded);
    if (KINDS.some((k) => !sent[k])) throw Error(`BLOCKED: ${name} wasn't played whole: it sent ${JSON.stringify(sent)}`);
  },
});

export const SCRIPT_3222: Run[] = [
  sixteenSessions('#3222\'s 16-session script', true),
  sixteenSessions('#3222\'s 16-session script in a world file that seeds no document', false),
];
