import { afterAll, beforeAll, expect, it } from 'vitest';
import { cleanup, type Line } from '../26/helpers.ts';
import { AC } from './criteria.ts';
import { DeepMcp, backendSession, dot } from './helpers.ts';

let mcp: DeepMcp;

beforeAll(async () => {
  mcp = await DeepMcp.open(await backendSession());
}, 600_000);
afterAll(async () => {
  mcp?.close();
  await cleanup();
});

async function show(args: Line, what: string): Promise<Line> {
  const shown = await mcp.call('deep_show', args);
  expect(shown.protocolError, `${what} reaches deep_show: ${JSON.stringify(shown.reply).slice(0, 1500)}`).toBe(false);
  return (shown.value ?? {}) as Line;
}

async function presented(args: Line, what: string): Promise<{ doc: unknown; rev: number }> {
  const value = await show(args, what);
  expect({ outcome: value.outcome, issues: value.issues }, `${what} presents with no issues: ${JSON.stringify(value).slice(0, 1500)}`).toEqual({ outcome: 'presented', issues: [] });
  expect(typeof value.rev, `${what} answers the revision it made: ${JSON.stringify(value).slice(0, 1500)}`).toBe('number');
  return { doc: value.doc, rev: Number(value.rev) };
}

async function minted(): Promise<{ doc: string; rev: number }> {
  const made = await presented({ doc: null, document: dot() }, 'deep_show with doc null and a native object document');
  expect(made.doc, 'the reply names the doc ID it minted').toMatch(/^[0-9A-Za-z]{26}$/);
  return { doc: String(made.doc), rev: made.rev };
}

it(`${AC.show} ${AC.composes} deep_show with doc null and a native JSON object document mints a 26-character doc ID, presents it with no issues, and that doc takes its next native-object revision`, async () => {
  const first = await minted();
  const next = await presented({ doc: first.doc, document: dot({}, 90) }, 'a native object revision of the minted doc');
  expect(next.rev, 'the minted doc takes the next revision, one after the first').toBe(first.rev + 1);
}, 300_000);

it(`${AC.show} dry_run true returns the schema issues of a document at its field and advances no revision`, async () => {
  const first = await minted();
  const clean = await show({ doc: first.doc, document: dot({}, 120), dry_run: true }, 'a dry run of a valid document');
  expect(clean.issues, `a dry run of a valid document returns its issues, none: ${JSON.stringify(clean).slice(0, 1500)}`).toEqual([]);
  const broken = await show({ doc: first.doc, document: dot({ unplanned_field: 1 }), dry_run: true }, 'a dry run of a document with an unknown field');
  expect(Array.isArray(broken.issues) && broken.issues.length > 0, `a dry run returns the schema issue: ${JSON.stringify(broken).slice(0, 1500)}`).toBe(true);
  expect(JSON.stringify(broken.issues), 'the issue names the unknown field').toContain('unplanned_field');
  const drawn = await presented({ doc: first.doc, document: dot({}, 120) }, 'the same valid document drawn for real');
  expect(drawn.rev, `the two dry runs made no revision: minted at ${first.rev}, drawn at ${drawn.rev}`).toBe(first.rev + 1);
}, 300_000);

it(`${AC.show} a legacy deep_show whose document is one string holding its JSON text still presents, as the minted doc's next revision`, async () => {
  const first = await minted();
  const legacy = await presented({ doc: first.doc, document: JSON.stringify(dot({}, 30)) }, 'a string-encoded document');
  expect(legacy.rev, 'the string-encoded revision is the minted doc\'s next').toBe(first.rev + 1);
}, 300_000);
