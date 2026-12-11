import { afterAll, beforeAll, expect, it } from 'vitest';
import { cleanup } from '../26/helpers.ts';
import { AC } from './criteria.ts';
import { DeepMcp, EXAMPLES, LLMS, LLMS_BUDGET, backendSession, tokens, type BackendSession } from './helpers.ts';

let world: BackendSession;
let mcp: DeepMcp;

beforeAll(async () => {
  world = await backendSession();
  mcp = await DeepMcp.open(world);
}, 300_000);
afterAll(async () => {
  mcp?.close();
  await cleanup();
});

async function llmsText(): Promise<string> {
  const { text, reply } = await mcp.read(LLMS);
  expect(text, `${LLMS} reads as text: ${JSON.stringify(reply).slice(0, 1500)}`).toEqual(expect.any(String));
  return text!;
}

it(`${AC.llms} resources/list lists ${LLMS}, and reading it in a backend repo returns its spec's exact check names and the happy path deep_status, deep_claim, deep_run in at most ${LLMS_BUDGET} tokens`, async () => {
  const listed = (await mcp.resources()).map((r) => String(r.uri));
  expect(listed, `resources/list names ${LLMS}`).toContain(LLMS);
  const text = await llmsText();
  expect(tokens(text), `${LLMS} is ${tokens(text)} tokens:\n${text}`).toBeLessThanOrEqual(LLMS_BUDGET);
  expect(world.checks.filter((name) => !text.includes(name)), `${LLMS} names every check .deepbuild/done.yaml names (${world.checks.join(', ')}):\n${text}`).toEqual([]);
  const path = ['deep_status', 'deep_claim', 'deep_run'].map((tool) => text.indexOf(tool));
  expect(path.every((at) => at >= 0) && path[0]! < path[1]! && path[1]! < path[2]!, `${LLMS} names deep_status, then deep_claim, then deep_run:\n${text}`).toBe(true);
}, 300_000);

it(`${AC.composes} ${LLMS} points at ${EXAMPLES}<family> for every starter #4411 lists, and no resource but ${EXAMPLES}<family> holds a starter document, each listed once`, async () => {
  const listed = (await mcp.resources()).map((r) => String(r.uri));
  expect(listed.filter((uri, i) => listed.indexOf(uri) !== i), 'no resource is listed twice').toEqual([]);
  const starters = listed.filter((uri) => uri.startsWith(EXAMPLES));
  expect(starters.length, `resources/list lists #4411's starters: ${listed.join(', ')}`).toBeGreaterThan(0);
  const text = await llmsText();
  expect(text, `${LLMS} points at ${EXAMPLES}<family>:\n${text}`).toContain(EXAMPLES);
  expect(starters.map((uri) => uri.slice(EXAMPLES.length)).filter((family) => !text.includes(family)), `${LLMS} names every starter family:\n${text}`).toEqual([]);
  const documents = await Promise.all(starters.map(async (uri) => (await mcp.read(uri)).text ?? ''));
  expect(documents.filter((document) => document.length === 0), 'every starter reads').toEqual([]);
  const holders: string[] = [];
  for (const uri of listed.filter((u) => !u.startsWith(EXAMPLES))) {
    const other = (await mcp.read(uri)).text ?? '';
    if (documents.some((document) => other.includes(document))) holders.push(uri);
  }
  expect(holders, 'no other resource, deep://llms.txt included, holds a starter document').toEqual([]);
}, 300_000);
