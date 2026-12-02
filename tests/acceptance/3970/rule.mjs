export const cellKey = ([cx, cz]) => `[${cx},${cz}]`;
export const cellOfPosition = ([x, , z], cellSize) => [Math.floor(x / cellSize), Math.floor(z / cellSize)];
const cellsApart = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
export const byCxThenCz = (a, b) => a[0] - b[0] || a[1] - b[1];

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

export function stepsHolding(sets, cell) {
  const key = cellKey(cell);
  return sets.map((set) => set.some((c) => cellKey(c) === key));
}

export function unloadAndReload(sets, cell) {
  const held = stepsHolding(sets, cell);
  const unload = held.findIndex((on, step) => step > 0 && held[step - 1] && !on);
  const reload = unload === -1 ? -1 : held.findIndex((on, step) => step > unload && on);
  return { unload, reload };
}
