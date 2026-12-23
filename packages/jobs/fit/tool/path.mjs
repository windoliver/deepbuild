function place(document, path) {
  const names = path.split('/');
  const last = names.pop();
  const step = (holder, name) => (holder !== null && typeof holder === 'object' && Object.hasOwn(holder, name) ? holder[name] : undefined);
  const holder = names.reduce(step, document);
  return typeof step(holder, last) === 'number' ? { holder, last } : null;
}

export function numberAt(document, path) {
  const at = place(document, path);
  return at && at.holder[at.last];
}

export function patched(document, paths, values) {
  const next = structuredClone(document);
  paths.forEach((path, i) => {
    const { holder, last } = place(next, path);
    holder[last] = values[i];
  });
  return next;
}
