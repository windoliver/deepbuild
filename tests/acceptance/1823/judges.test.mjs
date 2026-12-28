import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { CODE, KIND, REGISTRY, cleanFindings, droppedFrom, entriesOf, kitFindings, listingFindings, memberOf, refusalFindings, registryRows, repliesOf } from './judges.mjs';

const LISTING = Buffer.from(JSON.parse(readFileSync(new URL('./merge-base-registry.json', import.meta.url), 'utf8')).listing, 'utf8');
const ENTRY = entriesOf(LISTING).get(KIND);
const placeOf = (part) => part.byteOffset - LISTING.byteOffset;

function withoutEntry() {
  const from = placeOf(ENTRY) - 1;
  assert.equal(LISTING[from], 0x2c, 'a comma comes before the entry');
  return Buffer.concat([LISTING.subarray(0, from), LISTING.subarray(from + 1 + ENTRY.length)]);
}

function oneByteOff(part, text, byte) {
  const at = part.indexOf(text);
  assert.ok(at >= 0 && part[at] !== byte, `${JSON.stringify(text)} is in the part, and its first byte isn't the new one`);
  const moved = Buffer.from(LISTING);
  moved[placeOf(part) + at] = byte;
  return moved;
}

const naming = (findings, ...words) => findings.length > 0 && words.every((word) => findings.some((finding) => finding.includes(word)));

test('the registry judges pass the merge base\'s own listing, and fail it with the spring_chain entry taken out, naming the kind', () => {
  assert.deepEqual([listingFindings(LISTING, [LISTING]), kitFindings(LISTING, [LISTING])], [[], []]);
  const dropped = withoutEntry();
  assert.equal(entriesOf(dropped).size, entriesOf(LISTING).size - 1);
  assert.ok(droppedFrom([dropped], KIND) && !droppedFrom([LISTING], KIND));
  assert.ok(naming(listingFindings(LISTING, [dropped]), `no entry ${KIND}`), listingFindings(LISTING, [dropped]).join('\n'));
  assert.ok(naming(kitFindings(LISTING, [dropped]), `no result for ${KIND}`), kitFindings(LISTING, [dropped]).join('\n'));
});

test('the registry judges fail the merge base\'s listing with one byte of spring_chain\'s kit result or of its kit fixture changed, naming the kind and which', () => {
  const result = oneByteOff(memberOf(ENTRY, 'kit'), 'PASS', 0x46);
  const fixture = oneByteOff(memberOf(memberOf(ENTRY, 'value'), 'fixture'), '6,6,6', 0x37);
  assert.equal(result.length, LISTING.length);
  assert.ok(naming(listingFindings(LISTING, [result]), `entry ${KIND} differs`), listingFindings(LISTING, [result]).join('\n'));
  assert.ok(naming(kitFindings(LISTING, [result]), `${KIND}'s kit result differs`), kitFindings(LISTING, [result]).join('\n'));
  assert.ok(naming(listingFindings(LISTING, [fixture]), `entry ${KIND} differs`), listingFindings(LISTING, [fixture]).join('\n'));
  assert.ok(naming(kitFindings(LISTING, [fixture]), `${KIND}'s kit fixture differs`), kitFindings(LISTING, [fixture]).join('\n'));
  assert.deepEqual(kitFindings(LISTING, [oneByteOff(entriesOf(LISTING).get('rest_on'), 'PASS', 0x46)]), []);
});

test('the registry judges fail a reply that lists no constraint@1, and a reply\'s row is read byte for byte', () => {
  const tricky = Buffer.from(`{"kind":"registry","name":"${REGISTRY}","note":"a \\" quote, a } brace, a ] bracket and a \\\\","entries":[ {"name":"${KIND}","kit":{"verdict":"PASS"}} ]}`);
  const reply = (...rows) => Buffer.from(`{"ok":true,"replies":[{"uri":"deep://registries","registries":[${rows.join(' , ')}]}]}`);
  const other = '{"kind":"registry","name":"ease@1","entries":[]}', slot = `{"kind":"slot","name":"${REGISTRY}"}`;
  const [whole] = repliesOf(reply(other, LISTING.toString('utf8'), slot));
  assert.deepEqual(registryRows(whole, REGISTRY), [LISTING]);
  assert.deepEqual(registryRows(repliesOf(reply(tricky.toString('utf8'), other))[0], REGISTRY), [tricky]);
  assert.deepEqual(registryRows(repliesOf(reply(other, slot))[0], REGISTRY), []);
  assert.deepEqual([registryRows(undefined, REGISTRY), registryRows(Buffer.from('null'), REGISTRY), repliesOf(Buffer.from(''))], [[], [], []]);
  assert.ok(naming(listingFindings(LISTING, []), `no registry ${REGISTRY}`));
  assert.ok(naming(kitFindings(LISTING, []), `no registry ${REGISTRY}`, KIND));
  assert.ok(naming(listingFindings(LISTING, [LISTING, LISTING]), `2 registries named ${REGISTRY}`));
  assert.throws(() => kitFindings(withoutEntry(), [LISTING]), /^Error: INVALID: /);
});

const issue = (fields) => ({ check: 'document.validate', code: CODE, severity: 'error', ids: ['sway'], path: 'constraints/sway/kind', actual: KIND, what: 'a refusal', fix: 'a fix', ...fields });
const refused = (...issues) => ({ rev: 1, issues, outcome: 'refused' });
const PRESENTED = { rev: 1, issues: [], outcome: 'presented' };
const refusal = (reply) => refusalFindings(reply, 'sway', KIND, 'the document');

test('the refusal judge passes a refusal in follow_stream\'s shape, and fails a clean check, another code, an issue that names the constraint but not its kind field, and nothing', () => {
  assert.deepEqual(refusal(refused(issue({}))), []);
  assert.deepEqual(refusal(refused(issue({ code: 'ref_unresolved', path: 'items/tail' }), issue({}))), []);
  assert.ok(naming(refusal(PRESENTED), 'isn\'t refused at check', 'checks clean', `no error issue with the code ${CODE}`), refusal(PRESENTED).join('\n'));
  assert.ok(naming(refusal(refused(issue({ code: 'unknown_kind', ids: [], actual: null }))), `no error issue with the code ${CODE}`, '"unknown_kind" at "constraints/sway/kind"'));
  assert.ok(naming(refusal(refused(issue({ path: 'constraints/sway' }))), 'names the constraint\'s kind field, constraints/sway/kind', 'one is at "constraints/sway"'));
  assert.ok(naming(refusal(refused(issue({ path: 'constraints/other/kind' }))), 'names the constraint\'s kind field'));
  assert.ok(naming(refusal(refused(issue({ ids: [], actual: null }))), 'what follow_stream\'s holds'));
  assert.ok(naming(refusal(refused(issue({ actual: 'follow_stream' }))), 'what follow_stream\'s holds'));
  assert.ok(naming(refusal(refused(issue({ severity: 'warning' }))), `no error issue with the code ${CODE}`));
  assert.ok(naming(refusal({ rev: 1, issues: [issue({})], outcome: 'presented' }), 'isn\'t refused at check'));
  for (const nothing of [undefined, null, {}, { issues: null }]) assert.ok(naming(refusal(nothing), 'isn\'t refused at check', `no error issue with the code ${CODE}`));
});

test('the clean judge passes a presented document with no error, and fails a refused one, an error and nothing', () => {
  assert.deepEqual(cleanFindings(PRESENTED, 'the document'), []);
  assert.deepEqual(cleanFindings({ ...PRESENTED, issues: [issue({ severity: 'warning' })] }, 'the document'), []);
  assert.ok(naming(cleanFindings(refused(issue({})), 'the document'), 'not presented', `"${CODE}" at "constraints/sway/kind"`));
  assert.ok(naming(cleanFindings({ ...PRESENTED, issues: [issue({})] }, 'the document'), 'doesn\'t check clean'));
  for (const nothing of [undefined, null, {}]) assert.ok(naming(cleanFindings(nothing, 'the document'), 'not presented'));
});
