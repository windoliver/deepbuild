import { randomInt } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const ROWS = 40;
export const COLUMNS = 5;
export const NODES = 443;

// SPDX-License-Identifier: Apache-2.0. Ported from gpui-kit's crates/shell/src/tests/benchmark.rs (TEMPLATE) at e97fe438129c5e4ccab504f2e6fafd9a4e396bba, with its imports moved to @deepbuild/panel.
export function gridPanel({ rows = ROWS, columns = COLUMNS, extra = '' } = {}) {
  return `import { View, div, v_flex, h_flex, Button } from "@deepbuild/panel";

export default class Grid extends View {
  init() {
    this.rows = ${rows};
    this.columns = ${columns};
    ${extra}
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

export const heldArrayLine = 'this.held = new Array(3 << 18).fill(1.5);';

export function factors() {
  const a = randomInt(6, 12), b = randomInt(7, 13);
  return { a, b, marker: `ran:${a * b}` };
}

export function loopingPanel({ a, b }, { forever }) {
  const loop = forever ? 'for (;;) {}' : 'let s = 0; for (let i = 0; i < 100000; i += 1) { s += i % 7; } this.s = s;';
  return `import { View, div } from "@deepbuild/panel";

export default class Loops extends View {
  init() { this.n = 0; }
  render() {
    this.n += 1;
    if (this.n === 2) { ${loop} }
    return div().size_full().child(\`ran:\${${a} * ${b}}\`);
  }
}
`;
}

export function placedPanel({ a, b }, { left }) {
  return `import { View, div } from "@deepbuild/panel";

export default class Placed extends View {
  render() {
    const a = ${a};
    const b = ${b};
    return div().size_full().child(\`ran:\${a * b}\`).child(
      div().absolute().left(${left}).top(10).w(80).h(80).bg("#e020e0").child(\`esc:\${a + b}\`),
    );
  }
}
`;
}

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

export const ROW_HEIGHT = 24;
export const VIEW_HEIGHT = 480;
export const ROW_COUNT = 10_000;

export function listPanel() {
  return `import { View, List } from "@deepbuild/panel";

export default class Rows extends View {
  render() {
    return List.new("rows").rows("title").row_height(${ROW_HEIGHT}).h(${VIEW_HEIGHT});
  }
}
`;
}

export function tablePanel() {
  return `import { View, DataTable } from "@deepbuild/panel";

export default class Table extends View {
  render() {
    return DataTable.new("rows").columns(["title", "size"]).row_height(${ROW_HEIGHT}).h(${VIEW_HEIGHT});
  }
}
`;
}

export function rowCallbackPanel() {
  return `import { View, List, div } from "@deepbuild/panel";

export default class Callback extends View {
  render() {
    return List.new("rows").rows("title").row_height(${ROW_HEIGHT}).h(${VIEW_HEIGHT}).render_row((row) => div().child(\`cb:\${row}\`));
  }
}
`;
}

export function rowData() {
  const salt = randomInt(1000, 9999);
  return {
    columns: {
      title: Array.from({ length: ROW_COUNT }, (_, row) => `row ${row} #${salt}`),
      size: Array.from({ length: ROW_COUNT }, (_, row) => row * 3 + salt),
    },
  };
}

export function writePanel(source) {
  const dir = mkdtempSync(join(tmpdir(), 'deep-4375-panel-'));
  writeFileSync(join(dir, 'main.js'), source);
  return dir;
}
