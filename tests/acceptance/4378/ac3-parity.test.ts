import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ToolProcess, answerOutputs, none, partsOf, request, sameOutlines, show, toolFiles, type Line } from '../220/helpers.ts';
import { CORPUS, paramsOfParts } from './formula.ts';
import { AC, EM, HERE, inkDifferences, inkOf } from './helpers.ts';

const TOLERANCE = 0.05 * EM;
const SAME_POINT = 0.001;

async function typesetAll(requests: Line[], what: string): Promise<Line[]> {
  const p = ToolProcess.start(await toolFiles());
  requests.forEach((r) => p.send(request(r)));
  const answers: Line[] = [];
  for (let k = 0; k < requests.length; k++) answers.push((await p.answer(k, `${what}, request ${k + 1}`)).answer);
  expect(await p.end(), `${what}: the tool exits 0 at the end of its input`).toBe(0);
  return answers;
}
const probeOf = (answer: Line): Line => JSON.parse(Buffer.from(String(answer['outputs']?.['probe'] ?? ''), 'base64').toString('utf8')) as Line;
const svgOf = (answer: Line): Buffer => Buffer.from(String(answer['outputs']?.['svg'] ?? ''), 'base64');

describe(`${AC[3]} the new typesetter keeps the #220 parts, matches the reference renders and refuses what it can't convert`, () => {
  it(`${AC[3]} each corpus formula's glyph count, ink size, baseline and every part's ink box match the reference render within 0.05 em (0.8 u)`, async () => {
    const names = Object.keys(CORPUS);
    const answers = await typesetAll(names.map((n) => paramsOfParts(CORPUS[n]!)), 'the corpus');
    const failures = names.flatMap((name, k) => {
      const got = answerOutputs(answers[k]!, name);
      const want = inkOf(readFileSync(join(HERE, 'goldens', `${name}.svg`)), JSON.parse(readFileSync(join(HERE, 'goldens', `${name}.json`), 'utf8')) as Line, `${name}, the reference`);
      return inkDifferences(inkOf(got.svg, got.probe, name), want, TOLERANCE, name);
    });
    none(failures, 'differences from the reference renders');
  });

  it(`${AC[3]} each corpus formula typeset as parts draws exactly the outlines of its source typeset as one part, within 0.001 u`, async () => {
    const names = Object.keys(CORPUS).filter((n) => CORPUS[n]!.length > 1);
    const answers = await typesetAll(names.flatMap((n) => [paramsOfParts(CORPUS[n]!), paramsOfParts([CORPUS[n]!.join(' ')])]), 'parts and whole');
    const failures = names.flatMap((name, k) => {
      const parted = partsOf(svgOf(answers[2 * k]!)).parts;
      const whole = partsOf(svgOf(answers[2 * k + 1]!)).parts;
      if (parted.length !== CORPUS[name]!.length || whole.length !== 1) return [`${name}: ${parted.length} part groups for ${CORPUS[name]!.length} parts and ${whole.length} for the one part`];
      const empty = parted.filter((p) => p.subs.length === 0).map((p) => `${name}: the part ${p.source} draws nothing`);
      return [...empty, ...sameOutlines(parted.flatMap((p) => p.subs), whole[0]!.subs, SAME_POINT, [`${name} as parts`, `${name} as one part`])];
    });
    none(failures, 'parts whose glyphs drift from the one-part formula');
  });

  it(`${AC[3]} the job's tool refuses an unknown command and unbalanced braces with an issue and no SVG, and expands \\newcommand macros to the outlines of their expansion`, async () => {
    const macros = ['\\newcommand{\\R}{\\mathbb{R}}', '\\newcommand{\\half}[1]{\\frac{#1}{2}}'];
    const answers = await typesetAll([
      paramsOfParts(['\\foo{x} + 1']),
      paramsOfParts(['\\frac{a}{b']),
      paramsOfParts(['\\frac{a}{b}}']),
      paramsOfParts(['x \\in \\R + \\half{y}'], macros),
      paramsOfParts(['x \\in \\mathbb{R} + \\frac{y}{2}']),
    ], 'refusals and macros');
    const failures: string[] = [];
    const unknown = probeOf(answers[0]!);
    const unknownIssue = ((unknown['issues'] ?? []) as Line[]).find((i) => i['code'] === 'typeset.unknown_command');
    if (unknownIssue?.['command'] !== '\\foo') failures.push(`\\foo{x} + 1: no typeset.unknown_command naming \\foo: ${show(unknown)}`);
    if (svgOf(answers[0]!).length !== 0) failures.push('\\foo{x} + 1: an SVG was written');
    for (const [k, source] of [[1, '\\frac{a}{b'], [2, '\\frac{a}{b}}']] as const) {
      const probe = probeOf(answers[k]!);
      if (!((probe['issues'] ?? []) as Line[]).some((i) => typeof i['code'] === 'string' && i['code'].startsWith('typeset.'))) failures.push(`${source}: no typeset issue refuses it: ${show(probe)}`);
      if (svgOf(answers[k]!).length !== 0) failures.push(`${source}: an SVG was written`);
    }
    const expanded = partsOf(svgOf(answers[3]!)).parts;
    const written = partsOf(svgOf(answers[4]!)).parts;
    if (expanded.length !== 1 || written.length !== 1) failures.push(`the macro formula has ${expanded.length} part groups and its expansion ${written.length}, not one each: ${show(probeOf(answers[3]!))}`);
    else failures.push(...sameOutlines(expanded[0]!.subs, written[0]!.subs, SAME_POINT, ['x \\in \\R + \\half{y} with its macros', 'x \\in \\mathbb{R} + \\frac{y}{2}']));
    none(failures, 'refusals and macro expansion');
  });
});
