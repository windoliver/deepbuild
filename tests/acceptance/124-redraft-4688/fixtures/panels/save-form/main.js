import { View, div, v_flex, Button } from "@deepbuild/panel";

export default class SaveForm extends View {
  init() {
    this.saved = 0;
  }

  render() {
    return v_flex()
      .size_full()
      .p(8)
      .gap(6)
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
      );
  }
}
