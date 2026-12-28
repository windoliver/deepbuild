export const cellKey = ([cx, cz]) => `[${cx},${cz}]`;
export const cellOfKey = (key) => JSON.parse(key);
export const cellOfPosition = ([x, , z], cellSize) => [Math.floor(x / cellSize), Math.floor(z / cellSize)];
export const cellsApart = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
const byCxThenCz = (a, b) => a[0] - b[0] || a[1] - b[1];

export function activeCellsByRule({ mapCells, cellSize, loadRadius, unloadRadius, steps, anchorAfterStep }) {
  const ordered = [...mapCells].sort(byCxThenCz);
  const sets = [];
  let standing = new Set();
  for (let step = 0; step < steps; step++) {
    const anchorCell = cellOfPosition(step === 0 ? [0, 0, 0] : anchorAfterStep(step - 1), cellSize);
    const next = ordered.filter((cell) => {
      const apart = cellsApart(cell, anchorCell);
      return apart <= loadRadius || (apart <= unloadRadius && standing.has(cellKey(cell)));
    });
    standing = new Set(next.map(cellKey));
    sets.push(next);
  }
  return sets;
}

export const keysOfActive = (active) => (Array.isArray(active) ? active.map((entry) => (Array.isArray(entry?.cell) ? cellKey(entry.cell) : String(entry?.cell))) : null);

export function unloadsAndReloads(keysByStep, afterStep) {
  const everActive = new Set();
  const counted = { unloads: 0, reloads: 0, first: null };
  for (let step = 0; step < keysByStep.length; step++) {
    const now = new Set(keysByStep[step]);
    const before = new Set(step === 0 ? [] : keysByStep[step - 1]);
    const unloaded = [...before].filter((key) => !now.has(key));
    const reloaded = [...now].filter((key) => !before.has(key) && everActive.has(key));
    for (const key of now) everActive.add(key);
    if (step <= afterStep) continue;
    counted.unloads += unloaded.length;
    counted.reloads += reloaded.length;
    if (counted.first === null && (unloaded.length || reloaded.length)) counted.first = { step, unloaded, reloaded };
  }
  return counted;
}

export function borderCrossings(positions, cellSize) {
  const crossings = [];
  for (let step = 1; step < positions.length; step++) {
    const from = cellOfPosition(positions[step - 1], cellSize), to = cellOfPosition(positions[step], cellSize);
    if (cellKey(from) !== cellKey(to)) crossings.push({ step, from, to, borders: Math.abs(from[0] - to[0]) + Math.abs(from[1] - to[1]) });
  }
  return crossings;
}

export function firstDifference(a, b) {
  const steps = Math.max(a.steps.length, b.steps.length);
  for (let step = 0; step < steps; step++) {
    const [x, y] = [a.steps[step], b.steps[step]];
    if (x === undefined || y === undefined) return { step, what: 'step record', a: x === undefined ? 'none' : 'one', b: y === undefined ? 'none' : 'one' };
    for (const what of ['active', 'cellsDeepHash', 'itemHashes', 'arrays']) {
      const [left, right] = [JSON.stringify(x[what]), JSON.stringify(y[what])];
      if (left !== right) return { step, what: WHAT_DIFFERS[what], a: left, b: right };
    }
  }
  const checkpoints = Math.max(a.checkpoints.length, b.checkpoints.length);
  for (let n = 0; n < checkpoints; n++) {
    const [left, right] = [JSON.stringify(a.checkpoints[n] ?? null), JSON.stringify(b.checkpoints[n] ?? null)];
    if (left !== right) return { step: (a.checkpoints[n] ?? b.checkpoints[n]).step, what: 'full-state hash at a checkpoint', a: left, b: right };
  }
  return null;
}
const WHAT_DIFFERS = { active: 'active cell set', cellsDeepHash: "the cells item's full-state hash", itemHashes: "a logic item's step hash", arrays: "a logic item's array" };
