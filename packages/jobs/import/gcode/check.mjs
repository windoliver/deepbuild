const ORIGIN = [0, 0, 0];

function rowsOf(csv) {
  const [head, ...lines] = csv.trim().split('\n');
  const names = head.split(',');
  return lines.map((l) => Object.fromEntries(l.split(',').map((v, i) => [names[i], v])));
}

export function toolpathOutputs(outputs) {
  const text = (n) => Buffer.from(String(outputs?.[n] ?? ''), 'base64').toString('utf8');
  let doc;
  try { doc = JSON.parse(text('fragment')); } catch (e) { return `the fragment isn't JSON: ${e.message}`; }
  const items = Object.entries(doc?.items ?? {});
  if (doc?.format !== 1 || items.length !== 1) return 'the fragment is no document of format 1 with one item';
  const [id, item] = items[0];
  const points = item?.params?.points;
  if (item?.kind !== 'mark.line@1' || item.params.mode !== 'segments' || !Array.isArray(points)) return `items/${id} is no mark.line@1 in segments mode`;
  const rows = rowsOf(text('table'));
  const drawn = rows.some((r) => r.kind === 'extrude') ? 'extrude' : 'feed';
  const want = [];
  rows.forEach((r, i) => {
    if (r.kind === drawn) want.push(i ? [rows[i - 1].x, rows[i - 1].y, rows[i - 1].z].map(Number) : ORIGIN, [r.x, r.y, r.z].map(Number));
  });
  if (points.length !== want.length) return `items/${id} draws ${points.length / 2} segments where the table has ${want.length / 2} ${drawn} moves`;
  const at = want.findIndex((p, k) => !Array.isArray(points[k]) || points[k].length !== 3 || p.some((v, j) => v !== points[k][j]));
  return at < 0 ? undefined : `items/${id}/params/points/${at} is ${JSON.stringify(points[at])}, where the table's ${drawn} move at line ${rows.filter((r) => r.kind === drawn)[Math.floor(at / 2)].line} puts ${JSON.stringify(want[at])}`;
}
