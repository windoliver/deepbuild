export class Refused extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

export function childPath(parent, name) {
  if (parent === '/') return `/${name}`;
  return parent.endsWith('}') ? `${parent}${name}` : `${parent}/${name}`;
}

export function propertyPath(prim, name) {
  return `${prim}.${name}`;
}

export function appendElement(parent, token) {
  if (token.startsWith('{')) return `${parent}${token}`;
  return childPath(parent, token);
}

export function parentPath(path) {
  const i = Math.max(path.lastIndexOf('/'), path.lastIndexOf('}'));
  if (path[i] === '}') {
    const open = path.lastIndexOf('{', i);
    return path.slice(0, open) || '/';
  }
  return i <= 0 ? '/' : path.slice(0, i);
}

export function lastName(path) {
  const i = Math.max(path.lastIndexOf('/'), path.lastIndexOf('}'));
  return path.slice(i + 1);
}

export function composeListOp(opinions, key = JSON.stringify) {
  let list = [];
  for (const op of [...opinions].reverse()) {
    if (!op) continue;
    if (op.explicit !== undefined) { list = [...op.explicit]; continue; }
    const drop = new Set((op.deleted ?? []).map(key));
    list = list.filter((x) => !drop.has(key(x)));
    for (const x of op.added ?? []) if (!list.some((y) => key(y) === key(x))) list.push(x);
    const pre = op.prepended ?? [];
    if (pre.length) { const p = new Set(pre.map(key)); list = [...pre, ...list.filter((x) => !p.has(key(x)))]; }
    const app = op.appended ?? [];
    if (app.length) { const a = new Set(app.map(key)); list = [...list.filter((x) => !a.has(key(x))), ...app]; }
  }
  return list;
}

export function composeOffsets(outer, inner) {
  return { offset: outer.offset + outer.scale * inner.offset, scale: outer.scale * inner.scale };
}

export const IDENTITY = Object.freeze({ offset: 0, scale: 1 });
