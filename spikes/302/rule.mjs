const object = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const pair = (x) => Array.isArray(x) && x.length === 2 && x.every((n) => typeof n === 'number' && Number.isFinite(n));
const length = ([x, y]) => Math.hypot(x, y);

export const MOST_APART = 0.02;

export function verdict(record) {
  const sweeps = object(record) && object(record.sweeps) ? record.sweeps : null;
  const sums = ['slow', 'fast'].map((speed) => sweeps?.[speed]?.game_controller);
  if (!sums.every(pair)) return 'no';
  const [slow, fast] = sums.map(length);
  if (!(slow > 0 && fast > 0)) return 'no';
  return Math.abs(slow - fast) <= MOST_APART * Math.max(slow, fast) ? 'yes' : 'no';
}
