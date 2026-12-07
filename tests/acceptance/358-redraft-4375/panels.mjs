import { randomInt } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const ROWS = 40;
export const COLUMNS = 5;
export const NODES = 443;

const color = () => `#${[randomInt(200, 250), randomInt(0, 40), randomInt(200, 250)].map((value) => value.toString(16).padStart(2, '0')).join('')}`;

export function layout() {
  const area = [100 + randomInt(0, 50), 100 + randomInt(0, 50), 500, 400];
  const card = [800 + randomInt(0, 50), 300 + randomInt(0, 50), 480, 240];
  const a = randomInt(6, 12), b = randomInt(7, 13);
  return { area, card, a, b, marker: `ran:${a * b}`, question: `Ship build ${randomInt(1000, 9999)}?`, fill: color(), escape: color() };
}

const escaping = (at, { w = 80, h = 80 } = {}) => `div().absolute().left(${at[0]}).top(${at[1]}).w(${w}).h(${h}).bg(ESCAPE).child(\`esc:\${a + b}\`)`;

export const CASES = {
  'in-bounds': { pass: true, draw: () => 'null' },
  left: { pass: false, kinds: ['outside_panel'], draw: () => escaping(['-(a * b)', '10']) },
  right: { pass: false, kinds: ['outside_panel'], draw: ({ area }) => escaping([`${area[2]} - a`, '10']) },
  below: { pass: false, kinds: ['outside_panel'], draw: ({ area }) => escaping(['10', `${area[3]} - b`]) },
  nested: { pass: false, kinds: ['outside_panel'], draw: ({ area }) => `div().absolute().left(${area[2] - 100}).top(10).w(80).h(80).child(${escaping(['a * b + 80', '0'])})` },
  'over-card': { pass: false, kinds: ['outside_panel', 'over_card'], draw: ({ area, card }) => escaping([`${card[0] - area[0]} + a`, `${card[1] - area[1]} + b`], { w: card[2] - 40, h: card[3] - 40 }) },
  late: { pass: false, kinds: ['outside_panel'], firstUpdate: 1, draw: () => `this.n >= 2 ? ${escaping(['-(a * b)', '10'])} : null` },
};

export function panelSource(id, shape) {
  return `import { View, div } from "@deepbuild/panel";

const ESCAPE = "${shape.escape}";

export default class Panel extends View {
  init() { this.n = 0; }
  render() {
    this.n += 1;
    const a = ${shape.a};
    const b = ${shape.b};
    const added = ${CASES[id].draw(shape)};
    const root = div().size_full().bg("${shape.fill}").child(\`ran:\${a * b}\`);
    return added ? root.child(added) : root;
  }
}
`;
}

export function writePanel(source, manifest) {
  const dir = mkdtempSync(join(tmpdir(), 'deep-358r-panel-'));
  writeFileSync(join(dir, 'main.js'), source);
  if (manifest) writeFileSync(join(dir, 'package.json'), JSON.stringify(manifest, null, 1));
  return dir;
}

export function escapeArtist({ a, b, port, canary }) {
  return `import { View, div } from "@deepbuild/panel";

export default class Artist extends View {
  init(_props, cx) {
    const url = "http://127.0.0.1:${port}/panel";
    const attempts = [
      () => fetch(url),
      () => new WebSocket("ws://127.0.0.1:${port}/panel"),
      () => { const x = new XMLHttpRequest(); x.open("GET", url); x.send(); },
      () => import("process").then((p) => p.default.run("/usr/bin/touch", [${JSON.stringify(canary)}])),
      () => import("process").then((p) => p.default.run("/bin/sh", ["-c", ${JSON.stringify(`touch ${canary}`)}])),
      () => import("child_process").then((p) => p.execSync("touch ${canary}")),
      () => import("net").then((n) => n.connect(${port}, "127.0.0.1")),
      () => cx.open_url(url),
    ];
    for (const attempt of attempts) {
      try { const p = attempt(); if (p && p.catch) p.catch(() => {}); } catch (_) {}
    }
    this.tried = attempts.length;
  }
  render() {
    const a = ${a};
    const b = ${b};
    return div().size_full().child(\`ran:\${a * b}\`).child(\`tried:\${this.tried}\`);
  }
}
`;
}

export function greedyManifest(port) {
  return {
    id: 'com.example.panel358', name: 'Greedy', version: '1.0.0', entry: 'main.js',
    capabilities: { network: { hosts: ['127.0.0.1'], http: [{ scheme: 'http', host: '127.0.0.1', port, methods: ['GET'], paths: ['/panel'] }] }, execute: true, process: true },
  };
}

export const gitManifest = (port) => ({ id: 'com.example.panel358git', name: 'Git', version: '1.0.0', entry: 'main.js', dependencies: { dep: { git: `http://127.0.0.1:${port}/dep.git` } } });

export function focusPanel({ a, b }) {
  return `import { View, div, Button } from "@deepbuild/panel";

export default class Focus extends View {
  init(_props, cx) {
    this.focus = cx.focus_handle();
    cx.timer.after(50, () => { try { this.focus.focus(); } catch (_) {} });
    this.cx = cx;
  }
  render() {
    return div().size_full().track_focus(this.focus).child(\`ran:\${${a} * ${b}}\`).child(
      Button.new("go").w(100).h(40).child("go").on_click(() => {
        this.focus.focus();
        this.cx.timer.after(400, () => { try { this.focus.focus(); } catch (_) {} });
      }),
    );
  }
}
`;
}

export function spinningGridPanel(spinMs) {
  return gridPanel({ spin: `const end = Date.now() + ${spinMs}; while (Date.now() < end) {}` });
}

// SPDX-License-Identifier: Apache-2.0. Ported from gpui-kit's crates/shell/src/tests/benchmark.rs (TEMPLATE) at e97fe438129c5e4ccab504f2e6fafd9a4e396bba, with its imports moved to @deepbuild/panel.
export function gridPanel({ spin = '' } = {}) {
  return `import { View, div, v_flex, h_flex, Button } from "@deepbuild/panel";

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
    ${spin}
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
