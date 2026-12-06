import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parsePeakRss } from '../../../scripts/benchmark.mjs';

export const root = fileURLToPath(new URL('../../../', import.meta.url));

export const GRID_NODES = 443;

const GRID_PANEL = `import { View, div, v_flex, h_flex, Button } from "@deepbuild/panel";
export default class Grid extends View {
  render() {
    const rows = [];
    for (let row = 0; row < 40; row += 1) {
      const cells = [];
      for (let column = 0; column < 5; column += 1) cells.push(div().w(90).h(24).bg("#f8f8f8").child(\`\${row}:\${column}\`));
      rows.push(h_flex().gap(6).children(cells));
    }
    return v_flex().size_full().p(12).children(rows).child(Button.new("refresh").child("Refresh"));
  }
}
`;

let built;
export function buildRuntime() {
  if (built) return built;
  const result = spawnSync('sh', ['scripts/lease', 'cargo', 'build', '--release', '-p', 'deep-panel-runtime', '--bin', 'deep-panel-runtime', '--message-format=json-render-diagnostics'], { cwd: root, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024 });
  if (result.error || result.status !== 0) throw Error(`BLOCKED: deep-panel-runtime didn't build: ${result.error?.message ?? (result.stderr ?? '').slice(-2000)}`);
  const executable = result.stdout.split('\n').filter((line) => line.startsWith('{')).map((line) => JSON.parse(line))
    .find((message) => message.reason === 'compiler-artifact' && message.target?.name === 'deep-panel-runtime' && message.target.kind.includes('bin'))?.executable;
  if (!executable) throw Error('BLOCKED: cargo named no deep-panel-runtime binary it built');
  built = executable;
  return built;
}

export function writeGridPanel() {
  const dir = mkdtempSync(join(tmpdir(), 'deep-4375-grid-'));
  writeFileSync(join(dir, 'main.js'), GRID_PANEL);
  return dir;
}

export function benchGrid(executable, panel, panels, updates = 200) {
  const out = join(panel, `bench-${panels}.json`);
  const result = spawnSync('/usr/bin/time', ['-l', executable, 'bench', '--panel', panel, '--panels', String(panels), '--warmup', '64', '--updates', String(updates), '--out', out], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.error || result.status !== 0) throw Error(`deep-panel-runtime bench with ${panels} panel(s) failed: ${result.error?.message ?? (result.stderr ?? '').slice(-2000)}`);
  return { report: JSON.parse(readFileSync(out, 'utf8')), peakBytes: parsePeakRss(result.stderr, 'darwin') };
}

export function p95Ms(updateNs) {
  if (!Array.isArray(updateNs) || !updateNs.length) throw Error(`the bench reported no update times: ${JSON.stringify(updateNs)}`);
  const sorted = [...updateNs].sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * 0.95) - 1] / 1e6;
}

export function cpuSecondsOf(pid) {
  const out = spawnSync('/bin/ps', ['-o', 'cputime=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim();
  const match = out.match(/^(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)$/);
  return match ? Number(match[1] ?? 0) * 3600 + Number(match[2]) * 60 + Number(match[3]) : null;
}

export function executableRegionsOf(pid) {
  const result = spawnSync('vmmap', ['-wide', String(pid)], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (result.error || result.status !== 0) throw Error(`BLOCKED: vmmap of process ${pid} failed: ${result.error?.message ?? (result.stderr ?? '').slice(-1000)}`);
  return result.stdout.split('\n').flatMap((line) => {
    const match = line.match(/^(.+?)\s+([0-9a-f]+)-([0-9a-f]+)\s+\[[^\]]*\]\s+([r-][w-][x-])\/([r-][w-][x-])\s+(.*)$/);
    return match && match[4].endsWith('x') ? [{ type: match[1].trim(), start: match[2], end: match[3], protection: match[4], detail: match[6].trim() }] : [];
  });
}
