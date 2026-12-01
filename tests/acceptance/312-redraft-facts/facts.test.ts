import { expect, it } from 'vitest';
import { readFacts, registry, shipped } from '@deepbuild/adapters';
import type { Adapter, HookRequestLine } from '@deepbuild/adapters';
import { frozenDigests, listSchemas, validate } from '@deepbuild/contracts';

type Facts = Record<string, unknown> & { schema: unknown; versions: unknown; agent: unknown };

const FACTS_FILES = ['claude-code.facts.json', 'codex.facts.json'] as const;

const SECTIONS_THE_CORE_READS = [
  'hookTimeouts',
  'continuation',
  'launch',
  'modelFamily',
  'billing',
  'usage',
  'questionTools',
  'transcripts',
  'appLinks',
  'errorTexts',
] as const;

const RELEASED_VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z]+(?:\.[0-9A-Za-z]+)*)?$/;
const FACTS_SCHEMA_NAME = /^adapter\.facts@[1-9]\d*$/;
const UNCOVERED_VERSION = '0.0.1';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function shippedFacts(file: string): Facts {
  const facts = readFacts(file);
  expect(isRecord(facts), `${file} holds a JSON object`).toBe(true);
  return facts as Facts;
}

function coveredVersions(file: string): string[] {
  const { versions } = shippedFacts(file);
  expect(Array.isArray(versions), `${file} lists its versions`).toBe(true);
  return versions as string[];
}

function payloadSchemasByVersion(file: string): Record<string, unknown> {
  const { events } = shippedFacts(file);
  expect(isRecord(events) && isRecord(events.versions), `${file} lists its hooks' payload schemas by version`).toBe(true);
  return (events as { versions: Record<string, unknown> }).versions;
}

function valueOfType(types: string): unknown {
  const first = types.split('|')[0];
  if (first === 'object') return {};
  if (first === 'array') return [];
  if (first === 'number') return 1;
  if (first === 'boolean') return false;
  if (first === 'null') return null;
  return 'acceptance-312';
}

function wellFormedPromptPayload(file: string, version: string): Record<string, unknown> {
  const hooks = payloadSchemasByVersion(file)[version];
  expect(isRecord(hooks) && isRecord(hooks.UserPromptSubmit), `${file} lists a UserPromptSubmit payload for ${version}`).toBe(true);
  const required = (hooks as { UserPromptSubmit: { required?: Record<string, string> } }).UserPromptSubmit.required ?? {};
  const payload: Record<string, unknown> = {};
  for (const [field, types] of Object.entries(required)) payload[field] = valueOfType(types);
  payload.hook_event_name = 'UserPromptSubmit';
  return payload;
}

function promptRequest(agent: string, payload: Record<string, unknown>): HookRequestLine {
  return {
    v: 1,
    agent,
    event: 'UserPromptSubmit',
    seq: '1760013451123456789',
    id: '01K74FKZVK8Q2X5R7M3N9P4T6W',
    pid: 81234,
    ppid: 81200,
    matched: [],
    payload: payload as HookRequestLine['payload'],
  };
}

function shippedAdapterFor(file: string): { name: string; adapter: Adapter } {
  const name = shippedFacts(file).agent as string;
  return { name, adapter: shipped().get(name) };
}

function factsWith(file: string, change: (facts: Record<string, unknown>) => void): Adapter['facts'] {
  const facts = structuredClone(shippedFacts(file));
  change(facts);
  return facts as Adapter['facts'];
}

it('#312.facts the Claude Code and Codex facts files each name a published, frozen adapter.facts version and validate against it', () => {
  const published = new Set(listSchemas().map((entry) => entry.name));
  const frozen = frozenDigests();
  for (const file of FACTS_FILES) {
    const facts = shippedFacts(file);
    expect(typeof facts.schema, `${file} names its schema`).toBe('string');
    const schema = facts.schema as string;
    expect(schema, `${file} names an adapter.facts version`).toMatch(FACTS_SCHEMA_NAME);
    expect(published.has(schema), `${file} names ${schema}, a published schema`).toBe(true);
    expect(Object.hasOwn(frozen, schema), `${schema} has a frozen digest`).toBe(true);
    const result = validate(schema, facts);
    expect(result.ok ? [] : result.issues, `${file} validates against ${schema}`).toEqual([]);
  }
});

it('#312.facts the Claude Code and Codex facts files each name the released agent versions they cover, at least one, each once', () => {
  for (const file of FACTS_FILES) {
    const versions = coveredVersions(file);
    expect(versions.length, `${file} covers at least one version`).toBeGreaterThan(0);
    for (const version of versions) expect(version, `${file} names a released version, never a range or a tag`).toMatch(RELEASED_VERSION);
    expect(new Set(versions).size, `${file} names each version once`).toBe(versions.length);
  }
});

it('#312.facts every version the facts files cover has its hooks strict payload schemas, and no version they leave out has any', () => {
  for (const file of FACTS_FILES) {
    const versions = coveredVersions(file);
    const byVersion = payloadSchemasByVersion(file);
    expect(Object.keys(byVersion).sort(), `${file}'s payload schemas are for exactly the versions it covers`).toEqual([...versions].sort());
    for (const version of versions) {
      const hooks = byVersion[version];
      expect(isRecord(hooks) && Object.keys(hooks).length > 0, `${file} lists hooks for ${version}`).toBe(true);
    }
  }
});

it('#312.facts a well-formed prompt payload maps verified on each covered version and unverified on a version the facts do not cover', () => {
  for (const file of FACTS_FILES) {
    const versions = coveredVersions(file);
    expect(versions.length, `${file} covers at least one version`).toBeGreaterThan(0);
    expect(versions, `${UNCOVERED_VERSION} is a version ${file} leaves out`).not.toContain(UNCOVERED_VERSION);
    const { name, adapter } = shippedAdapterFor(file);
    for (const version of versions) {
      const mapped = adapter.mapHook(promptRequest(name, wellFormedPromptPayload(file, version)), version);
      expect(mapped.readings, `${file} reads a well-formed prompt on ${version} with no reading`).toEqual([]);
      expect(mapped.verified, `${file} verifies a well-formed prompt on ${version}`).toBe(true);
      expect(mapped.events.length, `${file} maps a prompt on ${version} to an event`).toBeGreaterThan(0);
    }
    const payload = wellFormedPromptPayload(file, versions[versions.length - 1]!);
    const uncovered = adapter.mapHook(promptRequest(name, payload), UNCOVERED_VERSION);
    expect(uncovered.verified, `${file} leaves a prompt on ${UNCOVERED_VERSION} unverified`).toBe(false);
    expect(uncovered.readings.some((reading) => reading.version === UNCOVERED_VERSION), `a reading names ${UNCOVERED_VERSION}`).toBe(true);
  }
});

it('#312.facts each facts section the core reads names the rule that reads it and its conformance case', () => {
  for (const file of FACTS_FILES) {
    const facts = shippedFacts(file);
    for (const section of SECTIONS_THE_CORE_READS) {
      const entry = facts[section];
      expect(isRecord(entry), `${file} has its ${section} section`).toBe(true);
      const { readBy, conformance } = entry as { readBy?: unknown; conformance?: unknown };
      expect(typeof readBy === 'string' && readBy.trim().length > 0, `${file}'s ${section} names the core rule that reads it`).toBe(true);
      expect(typeof conformance === 'string' && /^\S+$/.test(conformance), `${file}'s ${section} names its conformance case`).toBe(true);
    }
  }
});

it('#312.facts the shipped registry loads Claude Code and Codex under the names their facts give, holding the facts as shipped', () => {
  const adapters = shipped();
  for (const file of FACTS_FILES) {
    const facts = shippedFacts(file);
    expect(typeof facts.agent, `${file} names its adapter`).toBe('string');
    expect(adapters.names(), `the shipped registry lists ${String(facts.agent)}`).toContain(facts.agent);
    const adapter = adapters.get(facts.agent as string);
    expect(adapter.facts, `the ${String(facts.agent)} adapter holds ${file} as shipped`).toEqual(facts);
    expect((adapter.facts as Facts).versions, `the ${String(facts.agent)} adapter covers the versions ${file} names`).toEqual(facts.versions);
  }
});

it('#312.facts registration refuses Claude Code or Codex facts with no versions or an empty versions list', () => {
  for (const file of FACTS_FILES) {
    const { name, adapter } = shippedAdapterFor(file);
    expect(() => registry().register(name, { ...adapter }), `${file} as shipped registers`).not.toThrow();
    const withoutVersions = factsWith(file, (facts) => { delete facts.versions; });
    expect(() => registry().register(name, { ...adapter, facts: withoutVersions }), `${file} with no versions is refused`).toThrow();
    const emptyVersions = factsWith(file, (facts) => { facts.versions = []; });
    expect(() => registry().register(name, { ...adapter, facts: emptyVersions }), `${file} with an empty versions list is refused`).toThrow();
  }
});
