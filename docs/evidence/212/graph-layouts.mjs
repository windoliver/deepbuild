import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [base, change, out] = process.argv.slice(2);
const DOC = '01JB212GRAPH0000000000000A';
function replies(bin, calls, threads) {
  const evidence = mkdtempSync(join(tmpdir(), 'deep-212-graph-'));
  const scenario = { evidence, sessions: { s: { thread: 't', name: '#212 graph layouts', process: { pid: 4100, start: 1000 } } }, processes: [{ pid: 1, ppid: 0, start: 0 }],
    panels: { p1: { rect: [0, 0, 800, 600] } }, docs: { [DOC]: { panel: 'p1' } }, ...(threads ? { threads } : {}), calls };
  const r = spawnSync(bin, ['run'], { input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
  rmSync(evidence, { recursive: true, force: true });
  return JSON.parse((r.stdout ?? '').split('\n')[0] || '{}').replies ?? [];
}
const fixtures = (replies(change, [{ call: 'fixtures' }])[0]?.fixtures ?? []).filter((f) => f.module === 'graph');
function frame(bin, fixture, threads) {
  const [shown, evaluated] = replies(bin, [{ call: 'deep_show', session: 's', doc: DOC, document: fixture.document, include: ['issues'] }, { call: 'eval', doc: DOC }], threads);
  return { outcome: shown?.outcome, nodes: (evaluated?.nodes ?? []).map((n) => [n.operator, n.item, n.run, n.result]) };
}
const rows = fixtures.map((fixture) => {
  const before = frame(base, fixture, 1);
  const after = [1, 8].map((threads) => frame(change, fixture, threads));
  const layouts = (f) => f.nodes.filter(([operator]) => operator === 'graph.layout');
  return { fixture: fixture.name, outcome_before: before.outcome, outcome_after: after[0].outcome, nodes: before.nodes.length, layout_nodes: layouts(before).length,
    every_node_same_on_1_thread: JSON.stringify(before.nodes) === JSON.stringify(after[0].nodes),
    every_node_same_on_8_threads: JSON.stringify(before.nodes) === JSON.stringify(after[1].nodes) };
});
writeFileSync(out, `${JSON.stringify({ fixtures: rows }, null, 1)}\n`);
console.log(JSON.stringify(rows, null, 1));
