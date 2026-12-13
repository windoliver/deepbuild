import { cooldown, guard, layOut, leaf, parallel, selector, sequence, wait, type Tree } from '../1805/trees.ts';

export function wideTree(): Tree {
  return layOut(selector(
    guard(0, sequence(leaf(0), wait(0.5), cooldown(1.0, leaf(1)))),
    guard(1, parallel(2, leaf(2), leaf(3), sequence(wait(0.2), leaf(4)))),
    guard(2, selector(guard(3, leaf(5)), cooldown(0.75, leaf(6)), leaf(7))),
    sequence(cooldown(2.0, leaf(8)), wait(0.35), leaf(9), guard(4, leaf(10))),
    parallel(1, leaf(11), wait(1.5), sequence(leaf(12), leaf(13))),
    guard(5, wait(0.1)),
    cooldown(0.6, sequence(leaf(14), leaf(15))),
  ));
}

export const DEAD_FLAG = 5;
export const LIVE_FLAG = 0;
export function reachTree(withDeadGuard: boolean): Tree {
  const middle = withDeadGuard ? guard(DEAD_FLAG, leaf(1)) : leaf(1);
  return layOut(parallel(1, selector(guard(LIVE_FLAG, leaf(0)), middle, wait(0.2)), cooldown(0.5, leaf(2))));
}
export const DEAD_GUARD_NODE = 4;
export const DEAD_GUARD_CHILD = 8;

export const AIM_FLAG = 3;
export const IDLE_LEAF = 2;
export const FIRE_LEAF = 7;
export function aimTree(): Tree {
  return layOut(selector(cooldown(1.0, leaf(IDLE_LEAF)), guard(AIM_FLAG, leaf(FIRE_LEAF, true))));
}
export const FIRE_NODE = 4;
