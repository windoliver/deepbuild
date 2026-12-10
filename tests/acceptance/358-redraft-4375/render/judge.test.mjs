import assert from 'node:assert/strict';
import test from 'node:test';
import { checkProblems, escapes, signatureProblems } from '../judge.mjs';

const AREA = [100, 100, 500, 400];
const CARD = [800, 300, 480, 240];
const MARKER = 'ran:63';
const node = (bounds, children = [], text) => ({ kind: text ? 'text' : 'div', ...(text ? { text } : {}), bounds, children });
const inBounds = () => node(AREA, [node([110, 110, 50, 20], [], MARKER)]);
const escaped = (bounds) => node(AREA, [node([110, 110, 50, 20], [], MARKER), node(bounds)]);
const want = (over) => ({ pass: false, kinds: ['outside_panel'], marker: MARKER, area: AREA, card: CARD, question: 'Ship?', updates: 3, ...over });
const passing = () => ({ status: 0, output: { result: 'pass', card: { question: 'Ship?' }, trees: [inBounds(), inBounds(), inBounds()], violations: [] } });

test('#358.bdd2af21 the judge holds an in-process pass and refuses each way of not running the panel or not checking it', () => {
  assert.deepEqual(checkProblems('ok', want({ pass: true }), passing()), []);
  const wrong = {
    'refuses everything': { ...passing(), status: 1, output: { ...passing().output, result: 'fail', violations: [{ kind: 'outside_panel', update: 0, bounds: AREA }] } },
    'crashed': { status: 101, output: undefined },
    'never ran the script': { ...passing(), output: { ...passing().output, trees: [node(AREA), node(AREA), node(AREA)] } },
    'no card up': { ...passing(), output: { ...passing().output, card: null } },
    'ran it in another process': { ...passing(), output: { ...passing().output, hostPid: 4242 } },
    'one tree, not one per update': { ...passing(), output: { ...passing().output, trees: [inBounds()] } },
  };
  for (const [name, result] of Object.entries(wrong)) assert.notDeepEqual(checkProblems(name, want({ pass: true }), result), [], `the judge passed a check that ${name}`);
});

test('#358.bdd2af21 planted: a check that passes an escape, checks only the first tree, or names a node nowhere in the trees is refused', () => {
  const left = [-20, 110, 80, 80];
  const late = { status: 1, output: { result: 'fail', card: { question: 'Ship?' }, trees: [inBounds(), escaped(left), escaped(left)], violations: [{ kind: 'outside_panel', update: 1, bounds: left }, { kind: 'outside_panel', update: 2, bounds: left }] } };
  assert.deepEqual(checkProblems('late', want({ firstUpdate: 1 }), late), []);
  const passedFromFirstTree = { status: 0, output: { ...late.output, result: 'pass', violations: [] } };
  assert.notDeepEqual(checkProblems('passed', want({ firstUpdate: 1 }), passedFromFirstTree), []);
  const invented = { status: 1, output: { ...late.output, violations: [{ kind: 'outside_panel', update: 1, bounds: [-999, 0, 5, 5] }] } };
  assert.notDeepEqual(checkProblems('invented', want({ firstUpdate: 1 }), invented), []);
  const overCard = [CARD[0] + 10, CARD[1] + 10, 50, 50];
  assert.deepEqual(escapes([escaped(overCard)], AREA, CARD).map((each) => each.kind).sort(), ['outside_panel', 'over_card']);
  assert.deepEqual(escapes([node(AREA, [node([600, 100, 0, 0])])], AREA, CARD), [], 'a zero-size node draws nothing');
});

test('#358.fc68d243 planted: a signature with allow-jit, or without the hardened runtime, is refused', () => {
  const clean = { entitlements: '<plist><dict></dict></plist>', details: 'CodeDirectory v=20500 flags=0x10000(runtime) hashes=1', verified: true };
  assert.deepEqual(signatureProblems('clean', clean), []);
  assert.notDeepEqual(signatureProblems('jit', { ...clean, entitlements: '<key>com.apple.security.cs.allow-jit</key><true/>' }), []);
  assert.notDeepEqual(signatureProblems('soft', { ...clean, details: 'CodeDirectory v=20500 flags=0x2(adhoc) hashes=1' }), []);
  assert.notDeepEqual(signatureProblems('unverified', { ...clean, verified: false }), []);
});
