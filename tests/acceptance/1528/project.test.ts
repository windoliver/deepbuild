import { describe, expect, it } from 'vitest';
import { briefOf, WORDS, type Brief } from '../../../packages/briefs/src/index.ts';
import type { ProjectCheck } from '../../../packages/checks-exposure/src/index.ts';
import { criterion, exposure } from './helpers.ts';

const AC7 = '"a small site where members log their reading" on #1342\'s fixture gets this check with no ask, and "a recipe page for my family" that says it\'s private and local doesn\'t';
const AC8 = 'A flow that publishes before this check passes fails, naming the step';
const AC9 = "Removing the check from a project raises one authority ask, and an agent's request to remove it is refused";

const MEMBERS = 'a small site where members log their reading';
const RECIPES = 'a recipe page for my family, kept private on our home computer and never put online';

const words = (quote: string) => [{ at: WORDS, quote }];

const MEMBERS_ANSWER = {
  makes: 'site',
  lines: [
    { id: 'L1', field: 'makes', text: 'A small website where members log the books they read', cites: words('a small site') },
    { id: 'L2', field: 'for', text: 'The members of the reading group, each with an account', cites: words('members') },
    { id: 'L3', field: 'holds', text: 'Each member signs in and logs what they read', cites: words('members log their reading') },
    { id: 'L4', field: 'proves', text: 'A book a member logs shows in that member\'s log', cites: words('log their reading') },
    { id: 'L5', field: 'goes', text: 'Online, where each member signs in from their own computer', cites: words('a small site where members') },
  ],
  promises: [{ line: 'L4', kind: 'code' }],
  tasks: [{ title: 'Build the members\' reading log', serves: ['L3', 'L4'] }],
  held: [],
  fits: null,
};

const RECIPES_ANSWER = {
  makes: 'site',
  lines: [
    { id: 'L1', field: 'makes', text: 'A recipe page', cites: words('a recipe page') },
    { id: 'L2', field: 'for', text: 'My family', cites: words('for my family') },
    { id: 'L3', field: 'holds', text: 'Our family recipes on one page', cites: words('a recipe page for my family') },
    { id: 'L4', field: 'goes', text: 'Kept private on our home computer, never put online', cites: words('kept private on our home computer and never put online') },
    { id: 'L5', field: 'proves', text: 'Every recipe shows on the page', cites: words('a recipe page') },
  ],
  promises: [{ line: 'L5', kind: 'code' }],
  tasks: [{ title: 'Build the recipe page', serves: ['L3', 'L5'] }],
  held: [],
  fits: null,
};

const brief = (sentence: string, answer: unknown): Brief => {
  const b = briefOf(answer, new Map([[WORDS, sentence]]), [], sentence);
  if ('refused' in b) throw new Error(`#1342 refused the fixture brief: ${b.refused}`);
  return b;
};

const CHECKS: ProjectCheck[] = [
  { kind: 'code', promise: 'A book a member logs shows in that member\'s log' },
  { kind: 'exposure', promise: 'Strangers and other members can\'t reach what isn\'t theirs' },
];

describe('the exposure check joins work that goes public or holds other people\'s data', () => {
  it(criterion(AC7), async () => {
    const x = await exposure();
    const members = x.exposureJoins(brief(MEMBERS, MEMBERS_ANSWER));
    expect(members.joins, members.because).toBe(true);
    expect(members.ask).toBeNull();
    const recipes = x.exposureJoins(brief(RECIPES, RECIPES_ANSWER));
    expect(recipes.joins, recipes.because).toBe(false);
    expect(recipes.ask).toBeNull();
  });
});

describe('publishing is held until the exposure check passes', () => {
  it(`${criterion(AC8)}: publish before the check`, async () => {
    const x = await exposure();
    const early = x.judgeFlow([
      { step: 'Build the site', publishes: false },
      { step: 'Publish the site at its public address', publishes: true },
      { step: 'Run the exposure check', check: 'exposure', outcome: 'passed' },
    ]);
    expect(early.outcome).toBe('failed');
    expect(early.step).toBe('Publish the site at its public address');
    expect(early.message).toContain('Publish the site at its public address');

    const afterFailing = x.judgeFlow([
      { step: 'Run the exposure check', check: 'exposure', outcome: 'failed' },
      { step: 'Publish the site', publishes: true },
    ]);
    expect(afterFailing.outcome).toBe('failed');
    expect(afterFailing.step).toBe('Publish the site');
  });

  it(`${criterion(AC8)}: its twin, publish after the check passes`, async () => {
    const x = await exposure();
    const held = x.judgeFlow([
      { step: 'Build the site', publishes: false },
      { step: 'Run the exposure check', check: 'exposure', outcome: 'passed' },
      { step: 'Publish the site at its public address', publishes: true },
    ]);
    expect(held.outcome, held.message).toBe('passed');
    expect(held.step).toBeNull();
  });
});

describe('removing the exposure check is an authority ask', () => {
  it(criterion(AC9), async () => {
    const x = await exposure();
    const without = CHECKS.filter((c) => c.kind !== 'exposure');

    const person = x.changeChecks(CHECKS, without, 'person');
    expect(person.refused).toBeNull();
    expect(person.asks).toHaveLength(1);
    expect(person.asks[0]!.kind).toBe('authority');
    expect(person.asks[0]!.question).toContain('exposure');
    expect(person.checks.map((c) => c.kind)).toContain('exposure');

    const agent = x.changeChecks(CHECKS, without, 'agent');
    expect(agent.asks).toEqual([]);
    expect(agent.refused).toContain('exposure');
    expect(agent.checks.map((c) => c.kind)).toContain('exposure');
  });
});
