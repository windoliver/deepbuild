import { View, div, v_flex, h_flex, Button } from "@deepbuild/panel";

export default class ManyNodes extends View {
  init() {
    this.saved = 0;
    this.cells = 2000;
    this.columns = 40;
  }

  cell(index) {
    return Button.new(`cell-${index}`).accessibility_label(`Cell ${index}`).w(5).h(5);
  }

  row(row) {
    const cells = [];
    for (let index = row * this.columns; index < Math.min(this.cells, (row + 1) * this.columns); index += 1) {
      cells.push(this.cell(index));
    }
    return h_flex().gap(1).children(cells);
  }

  render() {
    const rows = [];
    for (let row = 0; row * this.columns < this.cells; row += 1) {
      rows.push(this.row(row));
    }
    return v_flex()
      .size_full()
      .p(4)
      .gap(1)
      .child(div().child(`Saved ${this.saved}`))
      .child(
        Button.new("save")
          .accessibility_label("Save")
          .w(80)
          .h(24)
          .child("Save")
          .on_click((_event, cx) => {
            this.saved += 1;
            cx.notify();
          }),
      )
      .children(rows);
  }
}
