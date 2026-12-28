export const KIND = { selector: 0, sequence: 1, parallel: 2, guard: 3, cooldown: 4, wait: 5, leaf: 6 } as const;
export type Kind = keyof typeof KIND;
export const NEEDS_SEEN = 1;
export const TREE_HEADER = 16;
export const NODE_BYTES = 32;

export interface Spec { kind: Kind; arg?: number; seconds?: number; needsSeen?: boolean; children?: Spec[] }
export interface Node { kind: Kind; first: number; count: number; arg: number; seconds: number; flags: number }
export interface Tree { nodes: Node[]; bytes: Buffer }

export const leaf = (id: number, needsSeen = false): Spec => ({ kind: 'leaf', arg: id, needsSeen });
export const guard = (flag: number, child: Spec): Spec => ({ kind: 'guard', arg: flag, children: [child] });
export const cooldown = (seconds: number, child: Spec): Spec => ({ kind: 'cooldown', seconds, children: [child] });
export const wait = (seconds: number): Spec => ({ kind: 'wait', seconds });
export const selector = (...children: Spec[]): Spec => ({ kind: 'selector', children });
export const sequence = (...children: Spec[]): Spec => ({ kind: 'sequence', children });
export const parallel = (need: number, ...children: Spec[]): Spec => ({ kind: 'parallel', arg: need, children });

export function layOut(root: Spec): Tree {
  const order: Spec[] = [root];
  const first = new Map<Spec, number>();
  for (let i = 0; i < order.length; i++) {
    const s = order[i]!;
    first.set(s, order.length);
    for (const c of s.children ?? []) order.push(c);
  }
  const nodes: Node[] = order.map((s) => ({
    kind: s.kind, first: s.children?.length ? first.get(s)! : 0, count: s.children?.length ?? 0,
    arg: s.arg ?? 0, seconds: s.seconds ?? 0, flags: s.needsSeen ? NEEDS_SEEN : 0,
  }));
  return { nodes, bytes: treeBytes(nodes) };
}

export function treeBytes(nodes: Node[]): Buffer {
  const b = Buffer.alloc(TREE_HEADER + NODE_BYTES * nodes.length);
  b.write('BTR1', 0, 'latin1');
  b.writeUInt32LE(1, 4);
  b.writeUInt32LE(nodes.length, 8);
  nodes.forEach((n, i) => {
    const at = TREE_HEADER + NODE_BYTES * i;
    b.writeUInt32LE(KIND[n.kind], at);
    b.writeUInt32LE(n.first, at + 4);
    b.writeUInt32LE(n.count, at + 8);
    b.writeUInt32LE(n.arg, at + 12);
    b.writeDoubleLE(n.seconds, at + 16);
    b.writeUInt32LE(n.flags, at + 24);
  });
  return b;
}

export const GUARD_TREE = { seen: 0, chase: 2, goA: 0, goB: 1 } as const;
export function guardTree(): Tree {
  return layOut(selector(guard(GUARD_TREE.seen, leaf(GUARD_TREE.chase)), sequence(leaf(GUARD_TREE.goA), leaf(GUARD_TREE.goB))));
}
export const GUARD_NODES = { chase: 3, patrol: [4, 5] } as const;

export const cooldownTree = (): Tree => layOut(cooldown(2.0, leaf(0)));
export const COOLDOWN_NODES = { cooldown: 0, leaf: 1 } as const;

export function fortyNodeTree(): Tree {
  return layOut(selector(
    guard(0, sequence(leaf(0), wait(0.25), leaf(1))),
    guard(1, parallel(2, leaf(2), leaf(3), leaf(4))),
    guard(2, cooldown(0.5, leaf(5))),
    guard(3, sequence(cooldown(1.0, leaf(6)), leaf(7))),
    guard(4, selector(leaf(8), leaf(9))),
    sequence(leaf(10), wait(0.5), leaf(11), guard(5, leaf(12))),
    parallel(1, leaf(13), wait(0.1)),
    guard(6, sequence(leaf(15), leaf(16), wait(0.2), leaf(17))),
    leaf(14),
    leaf(18),
  ));
}
export const FORTY_FLAGS = 7;

export const NEVER_SET_FLAG = 1;
export function reachTree(withDeadGuard: boolean): Tree {
  const live = guard(0, leaf(0));
  const rest = sequence(leaf(2), wait(0.5), leaf(3));
  return layOut(withDeadGuard ? selector(live, guard(NEVER_SET_FLAG, leaf(1)), rest) : selector(live, rest));
}
export const DEAD_GUARD_NODE = 2;

export const FIRE_LEAF = 0;
export function fireTree(): Tree {
  return layOut(selector(guard(0, leaf(FIRE_LEAF, true)), leaf(1)));
}
export const FIRE_NODE = 3;
