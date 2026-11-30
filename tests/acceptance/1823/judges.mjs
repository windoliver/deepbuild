import assert from 'node:assert/strict';

export const KIND = 'spring_chain';
export const REGISTRY = 'constraint@1';
export const CODE = 'module_missing';

export function settle(tag, findings, shown = 12) {
  assert.ok(findings.length === 0, `${tag}: ${findings[0]}${findings.length > 1 ? `\nall ${findings.length} findings:\n  ${findings.slice(0, shown).join('\n  ')}` : ''}`);
}

export const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const brief = (value, most = 600) => (JSON.stringify(value) ?? String(value)).slice(0, most);
export function parsed(bytes) {
  try {
    return JSON.parse(bytes.toString('utf8'));
  } catch {
    return undefined;
  }
}

const QUOTE = 0x22, ESCAPE = 0x5c, COMMA = 0x2c, OBJECT = 0x7b, OBJECT_END = 0x7d, LIST = 0x5b, LIST_END = 0x5d;
const SPACES = [0x20, 0x09, 0x0a, 0x0d];
const NOTHING = Buffer.alloc(0);
const pastSpaces = (bytes, at) => {
  while (SPACES.includes(bytes[at])) at += 1;
  return at;
};

function endOfValue(bytes, from) {
  let at = from;
  if (bytes[from] === QUOTE) {
    at += 1;
    while (at < bytes.length && bytes[at] !== QUOTE) at += bytes[at] === ESCAPE ? 2 : 1;
    return at + 1;
  }
  if (bytes[from] !== OBJECT && bytes[from] !== LIST) {
    while (at < bytes.length && ![...SPACES, COMMA, OBJECT_END, LIST_END].includes(bytes[at])) at += 1;
    return at;
  }
  let depth = 0;
  while (at < bytes.length) {
    if (bytes[at] === QUOTE) {
      at = endOfValue(bytes, at);
      continue;
    }
    if (bytes[at] === OBJECT || bytes[at] === LIST) depth += 1;
    if (bytes[at] === OBJECT_END || bytes[at] === LIST_END) depth -= 1;
    at += 1;
    if (depth === 0) break;
  }
  return at;
}

function partsOf(bytes) {
  const open = pastSpaces(bytes, 0);
  const keyed = bytes[open] === OBJECT;
  if (!keyed && bytes[open] !== LIST) return [];
  const parts = [];
  let at = pastSpaces(bytes, open + 1);
  while (at < bytes.length && bytes[at] !== OBJECT_END && bytes[at] !== LIST_END) {
    let key = null;
    if (keyed) {
      const end = endOfValue(bytes, at);
      key = parsed(bytes.subarray(at, end));
      at = pastSpaces(bytes, pastSpaces(bytes, end) + 1);
    }
    const end = Math.max(endOfValue(bytes, at), at + 1);
    parts.push({ key, bytes: bytes.subarray(at, end) });
    at = pastSpaces(bytes, end);
    if (bytes[at] === COMMA) at = pastSpaces(bytes, at + 1);
  }
  return parts;
}

export const memberOf = (bytes, key) => partsOf(bytes ?? NOTHING).find((part) => part.key === key)?.bytes ?? null;

export function repliesOf(line) {
  return isObject(parsed(line)) ? partsOf(memberOf(line, 'replies') ?? NOTHING).map((part) => part.bytes) : [];
}

export function registryRows(reply, name) {
  if (!reply || !isObject(parsed(reply))) return [];
  return partsOf(memberOf(reply, 'registries') ?? NOTHING).map((part) => part.bytes).filter((row) => {
    const value = parsed(row);
    return isObject(value) && value.kind === 'registry' && value.name === name;
  });
}

export function entriesOf(row) {
  return new Map(partsOf(memberOf(row, 'entries') ?? NOTHING).map((part) => [String(parsed(part.bytes)?.name), part.bytes]));
}

function difference(base, now) {
  let at = 0;
  while (at < base.length && at < now.length && base[at] === now[at]) at += 1;
  const near = (bytes) => JSON.stringify(bytes.toString('utf8', Math.max(0, at - 24), at + 24));
  return `at byte ${at}: the merge base's ${base.length} bytes read ${near(base)} there, and this build's ${now.length} read ${near(now)}`;
}

const noListing = (rows) => `the registries reply lists ${rows.length ? `${rows.length} registries named` : 'no registry'} ${REGISTRY}`;

export function listingFindings(base, rows) {
  if (rows.length !== 1) return [`${noListing(rows)}, so there is no listing to compare with the merge base's`];
  const [now] = rows;
  if (now.equals(base)) return [];
  const was = entriesOf(base), is = entriesOf(now);
  const findings = [];
  for (const [name, bytes] of was) {
    if (!is.has(name)) findings.push(`${REGISTRY} holds no entry ${name}, which the merge base's listing holds`);
    else if (!is.get(name).equals(bytes)) findings.push(`${REGISTRY}'s entry ${name} differs from the merge base's ${difference(bytes, is.get(name))}`);
  }
  for (const name of is.keys()) if (!was.has(name)) findings.push(`${REGISTRY} holds the entry ${name}, which the merge base's listing doesn't`);
  return [...findings, `${REGISTRY}'s listing differs from the merge base's ${difference(base, now)}`];
}

const PART = { kit: 'kit result', 'value.fixture': 'kit fixture' };
const heldParts = (entry) => partsOf(entry).flatMap((part) => (part.key === 'value' ? partsOf(part.bytes).map((inner) => ({ key: `value.${inner.key}`, bytes: inner.bytes })) : [part]));

export function kitFindings(base, rows) {
  const kept = entriesOf(base).get(KIND);
  if (!kept || !memberOf(kept, 'kit') || !memberOf(memberOf(kept, 'value'), 'fixture')) throw Error(`INVALID: the merge base's listing holds no ${KIND} entry with a kit result and a kit fixture`);
  if (rows.length !== 1) return [`${noListing(rows)}, so the constraint kit shows no result for ${KIND}`];
  const entry = entriesOf(rows[0]).get(KIND);
  if (!entry) return [`${REGISTRY} holds no entry ${KIND}, so the constraint kit gives no result for ${KIND}; the merge base's is ${memberOf(kept, 'kit').toString('utf8')}`];
  if (entry.equals(kept)) return [];
  const now = new Map(heldParts(entry).map((part) => [part.key, part.bytes]));
  const findings = [];
  for (const { key, bytes } of heldParts(kept)) {
    if (!now.has(key)) findings.push(`${KIND}'s entry holds no ${PART[key] ?? key}, which the merge base's holds`);
    else if (!now.get(key).equals(bytes)) findings.push(`${KIND}'s ${PART[key] ?? key} differs from the merge base's ${difference(bytes, now.get(key))}`);
  }
  return findings.length ? findings : [`${KIND}'s entry differs from the merge base's ${difference(kept, entry)}`];
}

export const droppedFrom = (rows, name) => rows.length === 1 && !entriesOf(rows[0]).has(name);

const errorsOf = (reply) => (Array.isArray(reply?.issues) ? reply.issues : []).filter((issue) => isObject(issue) && issue.severity === 'error');
const sameList = (a, b) => Array.isArray(a) && a.length === b.length && a.every((value, at) => value === b[at]);

export function refusalFindings(reply, constraint, kind, what) {
  const errors = errorsOf(reply);
  const path = `constraints/${constraint}/kind`;
  const findings = [];
  if (reply?.outcome !== 'refused') findings.push(`${what} isn't refused at check: its outcome is ${brief(reply?.outcome)}${reply?.outcome === 'presented' && !errors.length ? ' and no issue is an error, so it checks clean' : ''}`);
  const missing = errors.filter((issue) => issue.code === CODE);
  if (!missing.length) return [...findings, `${what} has no error issue with the code ${CODE}: ${errors.length ? `its errors are ${errors.map((issue) => `${brief(issue.code)} at ${brief(issue.path)}`).join(', ')}` : 'it has no error issue'}`];
  const named = missing.filter((issue) => issue.path === path);
  if (!named.length) return [...findings, `no ${CODE} issue of ${what} names the constraint's kind field, ${path}: ${missing.map((issue) => `one is at ${brief(issue.path)} with ids ${brief(issue.ids)}`).join(', ')}`];
  if (!named.some((issue) => sameList(issue.ids, [constraint]) && issue.actual === kind)) findings.push(`the ${CODE} issue at ${path} doesn't hold what follow_stream's holds, ids [${brief(constraint)}] and actual ${brief(kind)}: ${brief(named[0])}`);
  return findings;
}

export function cleanFindings(reply, what) {
  const errors = errorsOf(reply);
  const findings = [];
  if (reply?.outcome !== 'presented') findings.push(`${what} doesn't check clean: its outcome is ${brief(reply?.outcome)}, not presented`);
  if (errors.length) findings.push(`${what} doesn't check clean: ${errors.map((issue) => `${brief(issue.code)} at ${brief(issue.path)}`).join(', ')}`);
  return findings;
}
