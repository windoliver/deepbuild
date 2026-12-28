import { spawnSync } from 'node:child_process';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const [, , docsDir, outDir, ...bins] = process.argv;
const call = (bin, cmd, input) => {
  const r = spawnSync(bin, [cmd], { input: JSON.stringify(input) + '\n', encoding: 'utf8', maxBuffer: 1 << 28 });
  return JSON.parse(r.stdout.trim().split('\n')[0]);
};
const sha = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');
const DOCS = ['crowdDoc', 'gridDoc', 'fadeDoc', 'routeDoc', 'graph40Doc', 'cardsDoc'];
const ZOOMS = [1, 1.5, 2];
const PATH = [1, 1.2, 1.5, 1.5, 1.5, 2, 2.9, 2, 1.5, 1].map((zoom) => ({ zoom }));
const rows = [];
for (const [tag, bin] of bins.map((b) => b.split('='))) {
  mkdirSync(`${outDir}/${tag}`, { recursive: true });
  const look = call(bin, 'look', { look: 'clean' }).look;
  for (const name of DOCS) {
    const doc = JSON.parse(readFileSync(`${docsDir}/${name}.json`, 'utf8'));
    for (const zoom of ZOOMS) {
      const out = `${outDir}/${tag}/${name}-z${zoom}.png`;
      const r = call(bin, 'raster', { out, doc, look, t: 0, view: { zoom }, states: { 'verdict:01JB3990000000000000000001': 'needs_you' } });
      rows.push({ tag, what: `${name} raster z${zoom}`, ok: r.ok, sha: r.ok ? sha(out) : JSON.stringify(r).slice(0, 200) });
    }
    const l = call(bin, 'labels', { doc, look, path: PATH });
    rows.push({ tag, what: `${name} labels path`, ok: l.ok, sha: createHash('sha256').update(JSON.stringify(l)).digest('hex'), placed: l.ok ? l.steps.map((s) => Object.values(s.labels).filter((x) => x.state === 'placed').length).join(',') : l.code });
  }
}
writeFileSync(`${outDir}/rows.json`, JSON.stringify(rows, null, 1));
const tags = [...new Set(rows.map((r) => r.tag))];
const whats = [...new Set(rows.map((r) => r.what))];
let same = 0;
for (const w of whats) {
  const [a, b] = tags.map((t) => rows.find((r) => r.tag === t && r.what === w));
  const eq = a.ok && b.ok && a.sha === b.sha;
  same += eq;
  console.log(`${eq ? 'same' : 'DIFF'}  ${w.padEnd(26)} ${a.ok ? a.sha.slice(0, 16) : a.sha}  ${b.ok ? b.sha.slice(0, 16) : b.sha}${a.placed ? '  placed per stop ' + a.placed : ''}`);
}
console.log(`${same} of ${whats.length} identical`);
