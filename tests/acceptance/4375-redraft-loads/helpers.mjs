import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const HERE = fileURLToPath(new URL('.', import.meta.url));
export const AC2 = '#4375.520d20a5';
export const UPDATE_P95_MS = 1.93;
export const PEAK_RSS_PER_PANEL_MB = 4;
export const NODES = 443;
export const ROWS = 40;
export const COLUMNS = 5;
const WAIT_MINUTES = '60';
const THROTTLE = join(REPO, 'scripts', 'throttle.mjs');

const tail = (text = '') => String(text ?? '').trim().split('\n').slice(-15).join('\n').slice(-3000);

export function granted(cls, argv) {
  const run = spawnSync(process.execPath, [THROTTLE, cls, '--wait', WAIT_MINUTES, '--', ...argv], {
    cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 4 * 3_600_000, killSignal: 'SIGKILL',
    env: { ...process.env, CARGO_INCREMENTAL: '0' },
  });
  if (/^INCONCLUSIVE no grant/m.test(run.stdout ?? '')) assert.fail(`INCONCLUSIVE: no ${cls} grant within ${WAIT_MINUTES} minutes, so \`${argv.join(' ')}\` was not run: ${tail(run.stdout)}`);
  if (run.error) assert.fail(`BLOCKED: \`${argv.join(' ')}\` under a ${cls} grant did not finish: ${run.error.message}`);
  return run;
}

export function releaseRuntime() {
  const run = granted('build', ['cargo', 'build', '--release', '--locked', '-p', 'deep-panel-runtime', '--bin', 'deep-panel-runtime']);
  if (run.status !== 0) assert.fail(`BLOCKED: cargo build --release -p deep-panel-runtime exited ${run.status}: ${tail(run.stderr)}`);
  return join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'release', 'deep-panel-runtime');
}

export function gridPanelSource() {
  return `// SPDX-License-Identifier: Apache-2.0. Ported from gpui-kit's crates/shell/src/tests/benchmark.rs (TEMPLATE), #358's 443-node panel, with its imports moved to @deepbuild/panel.
import { View, div, v_flex, h_flex, Button } from "@deepbuild/panel";

export default class Grid extends View {
  init() {
    this.rows = ${ROWS};
    this.columns = ${COLUMNS};
  }

  cell(row, column) {
    return div()
      .flex()
      .items_center()
      .justify_center()
      .w(90)
      .h(24)
      .px(6)
      .rounded(4)
      .bg(\`#f8f8f8\`)
      .text_color(\`#111111\`)
      .text_sm()
      .child(\`\${row}:\${column}\`);
  }

  row(row) {
    const cells = [];
    for (let column = 0; column < this.columns; column += 1) {
      cells.push(this.cell(row, column));
    }
    return h_flex().gap(6).py(2).children(cells);
  }

  render(cx) {
    const rows = [];
    for (let row = 0; row < this.rows; row += 1) {
      rows.push(this.row(row));
    }
    return v_flex()
      .size_full()
      .p(12)
      .gap(4)
      .bg(\`#ffffff\`)
      .children(rows)
      .child(Button.new("refresh").px(10).py(4).rounded(6).bg(\`#2563eb\`).child("Refresh"));
  }
}
`;
}

export function writeGridPanel() {
  const dir = mkdtempSync(join(tmpdir(), 'deep-4375-loads-panel-'));
  writeFileSync(join(dir, 'main.js'), gridPanelSource());
  return dir;
}

export function measuredUnderTimedGrant(bin, panel) {
  const run = granted('timed', [process.execPath, join(HERE, 'measure.mjs'), bin, panel]);
  const last = (run.stdout ?? '').trim().split('\n').reverse().find((line) => line.startsWith('{'));
  if (run.status !== 0 || !last) assert.fail(`BLOCKED: measure.mjs exited ${run.status}: ${tail(run.stderr)}\n${tail(run.stdout)}`);
  return JSON.parse(last);
}

export function cpuSeconds(pid) {
  const out = spawnSync('/bin/ps', ['-o', 'cputime=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim();
  const match = out.match(/^(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)$/);
  return match ? Number(match[1] ?? 0) * 3600 + Number(match[2]) * 60 + Number(match[3]) : null;
}

export function executableRegionsOutsideText(vmmapText) {
  return vmmapText.split('\n').filter((line) => {
    const match = line.match(/^(.+?)\s+[0-9a-f]+-[0-9a-f]+\s+\[[^\]]*\]\s+([r-][w-][x-])\/[r-][w-][x-]/);
    return match && match[2][2] === 'x' && !match[1].includes('__TEXT');
  });
}
