import { after, test } from 'node:test';
import { ITEM, TEST_MS, brief, glbJson, holds, imported, judgeFails, judgePasses, namingNode, none, refusedProblems, replies, sceneCall, tidy, treeGlb } from './helpers.mjs';

const AC6 = 'AC6 #1994.60040ca1';

after(tidy);

const FILES = [
  { name: 'listed-twice', who: 'the file whose node 0 lists node 1 twice', children: [[1, 1], []], reachedTwice: 1 },
  { name: 'two-parents', who: 'the file whose nodes 1 and 2 both list node 3', children: [[1, 2], [3], [3], []], reachedTwice: 3 },
  { name: 'lists-itself', who: 'the file whose node 2 lists itself', children: [[1, 2], [], [2]], reachedTwice: 2 },
];
const CHAIN = Array.from({ length: 40 }, (_, at) => (at < 39 ? [at + 1, at + 1] : []));
const SECOND_MS = 1000;

const judged = (reply, { who, reachedTwice }) => refusedProblems(reply, 'node_two_parents', namingNode(reachedTwice), who);

test(`${AC6} a .glb whose node 0 lists node 1 twice, one whose nodes 1 and 2 both list node 3, and one whose node lists itself are each refused with node_two_parents, naming the node`, { timeout: TEST_MS }, () => {
  const glbs = FILES.map(({ children }) => treeGlb(children, true));
  FILES.forEach(({ who, children }, at) => holds(JSON.stringify(glbJson(glbs[at]).nodes.map((node) => node.children ?? [])) === JSON.stringify(children), `${who} lists its children as its criterion says`));

  const [first] = FILES;
  const admitted = { frames: [{ frame: 0 }], imports: [{ item: ITEM, sha256: '', materials: [], textures: [], dropped: [] }] };
  judgePasses(judged({ code: 'node_two_parents', reason: `items/${ITEM}/params/sha256: node 1 is reached twice` }, first), 'a refusal with node_two_parents that names node 1');
  judgeFails(judged(admitted, first), 'is not refused', 'an import that admits the first file and draws node 1\'s mesh twice');
  judgeFails(judged({ code: 'out_of_range', reason: `items/${ITEM}/params/sha256: node_two_parents: node 1 is reached twice` }, first), 'not with node_two_parents', 'a refusal under another code');
  judgeFails(judged({ code: 'node_two_parents', reason: `items/${ITEM}/params/sha256` }, first), 'without naming node 1', 'a refusal that names no node');
  judgeFails(judged({ code: 'node_two_parents', reason: `items/${ITEM}/params/sha256: node 1 is reached twice` }, FILES[1]), 'without naming node 3', 'a refusal that names another node');

  const { replies: answers } = replies(FILES.map(({ name }, at) => sceneCall(glbs[at], name)));
  none(FILES.flatMap((file, at) => judged(answers[at], file)), 'the three files with a node reached twice');
});

function withinASecondProblems(got, who) {
  if (got?.late !== undefined) return [`${who} is not refused in under 1 s: the import had not answered after ${got.late} ms`];
  if (typeof got?.refused !== 'string') return [`${who} is not refused. The import returned ${brief(got)}`];
  return [];
}

test(`${AC6} a .glb of 40 nodes where each lists the next one twice is refused in under 1 s`, { timeout: TEST_MS }, () => {
  const glb = treeGlb(CHAIN, false);
  const { nodes } = glbJson(glb);
  holds(nodes.length === 40 && nodes.every((node, at) => JSON.stringify(node.children ?? []) === JSON.stringify(CHAIN[at])), 'the file holds 40 nodes, each but the last listing the next one twice');

  const who = 'the file of 40 nodes';
  judgePasses(withinASecondProblems({ refused: '"params/sha256: node_two_parents: node 1 is reached twice"' }, who), 'a refusal inside the second');
  judgeFails(withinASecondProblems({ late: SECOND_MS }, who), 'had not answered after 1000 ms', 'an import that walks every path');
  judgeFails(withinASecondProblems({ imported: { nodes: [] } }, who), 'is not refused', 'an import that admits the file');

  none(withinASecondProblems(imported(glb, 'forty-nodes', SECOND_MS), who), who);
});
