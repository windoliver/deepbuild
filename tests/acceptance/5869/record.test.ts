import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO, failsNaming, isObject, none, show, type JsonObject, type JsonValue } from '../549/helpers.ts';
import { AC, taskOf } from './helpers.ts';

const RECORD = 'docs/evidence/5869/readings.json';
const README = 'crates/deep-relay/README.md';

const read = (path: string): string => {
  expect(existsSync(join(REPO, path)), `${path} exists (README: The ceiling reading)`).toBe(true);
  return readFileSync(join(REPO, path), 'utf8');
};
function recordedCeiling(): JsonObject {
  const record = JSON.parse(read(RECORD)) as JsonValue;
  const ceiling = isObject(record) ? record['ceiling'] : undefined;
  expect(isObject(ceiling), `${RECORD}'s ceiling is an object, got ${show(record, 400)}`).toBe(true);
  return ceiling as JsonObject;
}

function recordFailures(c: JsonObject): string[] {
  const f: string[] = [];
  const matches = Number(c['matches']);
  if (!Number.isInteger(c['matches']) || matches < 1) f.push(`the ceiling's matches is ${show(c['matches'])}, not a count`);
  if (c['connections'] !== matches * 8) f.push(`the ceiling's connections is ${show(c['connections'])}, not eight for each of ${matches} matches`);
  if (!(Number(c['forward_ms']) > 5 || Number(c['closed']) > 0)) f.push(`the ceiling stopped with a p99 forward time of ${show(c['forward_ms'])} ms and ${show(c['closed'])} closed, where matches are added until it passes 5 ms or a connection is closed`);
  if (typeof c['machine'] !== 'string' || c['machine'].trim() === '') f.push(`the ceiling names no machine: ${show(c['machine'])}`);
  if (typeof c['load'] !== 'number') f.push(`the ceiling names no load: ${show(c['load'])}`);
  if (c['profile'] !== 'release') f.push(`the ceiling's build profile is ${show(c['profile'])}, not release`);
  return f;
}

function sentenceFailures(readme: string, c: JsonObject): string[] {
  const sentences = readme.split('\n').flatMap((l) => l.split(/(?<=\.)\s+(?=[A-Z`])/)).filter((s) => s.includes('(#5869)') && /matches of eight/.test(s));
  if (sentences.length !== 1) return [`${README} holds ${sentences.length} sentences with "matches of eight" and (#5869), not one`];
  const said = sentences[0]!;
  const f: string[] = [];
  const count = (of: string): number => Number((new RegExp(`(\\d[\\d,]*) ${of}`).exec(said)?.[1] ?? 'NaN').replaceAll(',', ''));
  if (count('matches of eight') !== c['matches']) f.push(`the README's sentence says ${count('matches of eight')} matches of eight, where the recorded ceiling is ${show(c['matches'])}`);
  if (count('connections') !== c['connections']) f.push(`the README's sentence says ${count('connections')} connections, where the recorded ceiling is ${show(c['connections'])}`);
  if (!said.includes(String(c['machine']))) f.push(`the README's sentence doesn't name the machine ${show(c['machine'])}`);
  if (!/\brelease\b/.test(said)) f.push("the README's sentence doesn't name the release build");
  return f;
}

describe(`${AC[6]} the count where one relay is full is on record`, () => {
  it(`${AC[6]} the ceiling reading is recorded with its machine, its load and its build profile, and the README's sentence states the same count`, () => {
    const ceiling = recordedCeiling();
    none([...recordFailures(ceiling), ...sentenceFailures(read(README), ceiling)], `${RECORD} and ${README}`);
    expect(taskOf('ceiling').command.length, 'the ceiling has its own perf task').toBeGreaterThan(0);
  });

  it(`${AC[6]} (planted) a README sentence that states another count than the recorded one is caught`, () => {
    const ceiling = recordedCeiling();
    const other = { ...ceiling, matches: Number(ceiling['matches']) + 1, connections: Number(ceiling['connections']) + 8 };
    failsNaming(sentenceFailures(read(README), other), [/sentence says \d+ matches of eight, where the recorded ceiling is \d+/], "a README whose count isn't the record's");
  });
});
