import { View, div, v_flex, h_flex, Button, signal } from "@deepbuild/panel";

export default class Grid extends View {
  init() {
    this.cells = 200;
    this.columns = 5;
    this.bound = ["bound"].map((initial) => signal(initial));
  }

  cell(index) {
    const row = Math.floor(index / this.columns);
    const column = index % this.columns;
    const text = index < this.bound.length ? this.bound[index] : `${row}:${column}`;
    return div()
      .flex()
      .items_center()
      .justify_center()
      .w(90)
      .h(24)
      .px(6)
      .rounded(4)
      .bg(`#f8f8f8`)
      .text_color(`#111111`)
      .text_sm()
      .child(text);
  }

  row(row) {
    const cells = [];
    for (let index = row * this.columns; index < Math.min(this.cells, (row + 1) * this.columns); index += 1) {
      cells.push(this.cell(index));
    }
    return h_flex().gap(6).py(2).children(cells);
  }

  render(cx) {
    const rows = [];
    for (let row = 0; row * this.columns < this.cells; row += 1) {
      rows.push(this.row(row));
    }
    return v_flex()
      .size_full()
      .p(12)
      .gap(4)
      .bg(`#ffffff`)
      .children(rows)
      .child(Button.new("refresh").px(10).py(4).rounded(6).bg(`#2563eb`).child("Refresh"));
  }
}
