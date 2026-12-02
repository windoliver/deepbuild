import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, copyCheckout, corpusCheck, cutBack, ENTRY, facts, FACTS_FILES, handshakeEntries, heldList, namesWord, root,
  type FactsFile, type Obj,
} from '../2854/helpers.ts';

const FIRST_FACTS_WITH_HANDSHAKE = 9;
const ENTRY_FIELDS = ['versions', 'revision', 'request'] as const;

function followLocalRef(schema: Obj, node: unknown): Obj | undefined {
  let at = node && typeof node === 'object' && !Array.isArray(node) ? (node as Obj) : undefined;
  for (let hops = 0; at && typeof at.$ref === 'string' && hops < 16; hops++) {
    const match = /^#\/(\$defs|definitions)\/([^/]+)$/.exec(at.$ref);
    const next = match ? (schema[match[1]!] as Obj | undefined)?.[match[2]!] : undefined;
    at = next && typeof next === 'object' && !Array.isArray(next) ? (next as Obj) : undefined;
  }
  return at;
}

function publishedFactsSchemaFailures(file: FactsFile, name: unknown): string[] {
  const where = `adapters/${file}.facts.json`;
  const match = typeof name === 'string' ? /^adapter\.facts@(\d+)$/.exec(name) : null;
  if (!match || Number(match[1]) < FIRST_FACTS_WITH_HANDSHAKE) {
    return [`${where}: its schema is ${JSON.stringify(name)}, not adapter.facts@${FIRST_FACTS_WITH_HANDSHAKE} or a later adapter.facts@N`];
  }
  const path = `packages/contracts/schemas/${name}.json`;
  if (!existsSync(join(root, path))) return [`${where}: names ${name}, but ${path} does not exist`];
  let schema: Obj;
  try { schema = JSON.parse(readFileSync(join(root, path), 'utf8')) as Obj; } catch (error) { return [`${path} is not JSON: ${String(error)}`]; }
  const section = followLocalRef(schema, (schema.properties as Obj | undefined)?.mcpHandshake);
  if (!section) return [`${path}: defines no mcpHandshake`];
  const entries = followLocalRef(schema, (section.properties as Obj | undefined)?.entries);
  if (entries?.type !== 'array') return [`${path}: mcpHandshake.entries is not defined as a list`];
  const entry = followLocalRef(schema, entries.items);
  const properties = (entry?.properties ?? {}) as Obj;
  const required = Array.isArray(entry?.required) ? (entry.required as unknown[]) : [];
  const lacking = ENTRY_FIELDS.filter((field) => !properties[field] || !required.includes(field));
  return lacking.length ? [`${path}: an mcpHandshake entry does not define and require ${lacking.join(', ')}`] : [];
}

function readRecordedRequest(request: string): Obj | string {
  const path = join(root, request);
  if (!path.startsWith(`${root}/`) || !existsSync(path)) return `the recorded request ${request} does not exist`;
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Obj) : `${request} is not one JSON object`;
  } catch {
    return `${request} is not one JSON document`;
  }
}

function handshakeFactsFailures(file: FactsFile): string[] {
  const f = facts(file);
  const where = `adapters/${file}.facts.json`;
  const failures = publishedFactsSchemaFailures(file, f.schema);
  const { revisions: held = [], failure } = heldList();
  if (failure) failures.push(failure);
  const section = f.mcpHandshake;
  if (!section || typeof section !== 'object' || Array.isArray(section)) failures.push(`${where}: has no mcpHandshake section`);
  else {
    for (const key of ['readBy', 'conformance']) {
      const value = (section as Obj)[key];
      if (typeof value !== 'string' || !value.trim()) failures.push(`${where}: mcpHandshake.${key} is not a non-empty string`);
    }
    if (!Array.isArray((section as Obj).entries)) failures.push(`${where}: mcpHandshake.entries is not a list`);
  }
  const entries = handshakeEntries(f);
  const versions = Array.isArray(f.versions) ? (f.versions as string[]) : [];
  if (!versions.length) failures.push(`${where}: lists no covered versions`);
  for (const version of versions) {
    const naming = entries.filter((entry) => entry.versions.includes(version));
    if (naming.length !== 1) { failures.push(`${file} ${version}: ${naming.length} mcpHandshake entries name this version, not 1`); continue; }
    const { revision, request } = naming[0]!;
    if (!held.includes(revision)) failures.push(`${file} ${version}: mcpHandshake names revision ${JSON.stringify(revision)}, which ${ENTRY} does not hold (${held.join(', ')})`);
    const want = `adapters/corpus/${file}/${version}/mcp-initialize.json`;
    if (request !== want) failures.push(`${file} ${version}: mcpHandshake's request is ${JSON.stringify(request)}, not ${want}`);
    const recorded = readRecordedRequest(request);
    if (typeof recorded === 'string') { failures.push(`${file} ${version}: ${recorded}`); continue; }
    if (recorded.method !== 'initialize') failures.push(`${file} ${version}: ${request} is not an initialize request (method ${JSON.stringify(recorded.method)})`);
    const sent = (recorded.params as Obj | undefined)?.protocolVersion;
    if (sent !== revision) failures.push(`${file} ${version}: ${request} names protocolVersion ${JSON.stringify(sent)}, not the facts' ${revision}`);
  }
  return failures;
}

function revisionsTheFactsName(): Map<string, Array<{ agent: string; versions: string[] }>> {
  const named = new Map<string, Array<{ agent: string; versions: string[] }>>();
  for (const file of FACTS_FILES) {
    const f = facts(file);
    for (const entry of handshakeEntries(f)) {
      const list = named.get(entry.revision) ?? [];
      list.push({ agent: String(f.agent), versions: entry.versions });
      named.set(entry.revision, list);
    }
  }
  return named;
}

describe(`${AC.facts} each agent's facts name the revision its client opens the handshake with, at adapter.facts@9 or any later version`, () => {
  for (const file of FACTS_FILES) {
    it(`${AC.facts} ${file}'s facts, at adapter.facts@9 or a later published adapter.facts@N that defines mcpHandshake, name for every covered version one held revision and the recorded request adapters/corpus/${file}/<version>/mcp-initialize.json that names it`, () => {
      expect(handshakeFactsFailures(file), `adapters/${file}.facts.json, version by version`).toEqual([]);
    });
  }

  it(`${AC.facts} with mcp.handshake@1's enum cut back to lack a revision the facts name, node scripts/corpus.mjs check exits non-zero with a line naming the agent, the version and the revision`, () => {
    const named = revisionsTheFactsName();
    expect([...named.keys()], "the revisions the claude-code and codex facts' mcpHandshake entries name").not.toEqual([]);
    const { revisions, failure } = heldList();
    expect(failure, `the contract entry ${ENTRY}`).toBeUndefined();
    expect([...named.keys()].filter((revision) => !revisions!.includes(revision)), `revisions the facts name that ${ENTRY} lacks before the cut`).toEqual([]);

    const copy = copyCheckout();
    const linesBeforeTheCut = new Set(corpusCheck(copy).lines);
    const missing: string[] = [];
    for (const [revision, agents] of named) {
      cutBack(copy, revision);
      const after = corpusCheck(copy);
      expect(after.status, `node scripts/corpus.mjs check with ${ENTRY}'s enum less ${revision}: its exit code`).not.toBe(0);
      const fresh = after.lines.filter((line) => !linesBeforeTheCut.has(line));
      for (const { agent, versions } of agents) {
        const line = fresh.find((l) => namesWord(l, agent) && namesWord(l, revision) && versions.some((version) => namesWord(l, version)));
        if (!line) missing.push(`less ${revision}: no line names ${agent}, one of ${versions.join(', ')}, and ${revision}; new lines: ${JSON.stringify(fresh.slice(0, 20))}`);
      }
    }
    expect(missing, 'the check names the agent, the version and the revision the cut list lacks').toEqual([]);
  }, 900_000);
});
