import { View, div, v_flex, Dialog } from "@deepbuild/panel";

export default class DialogFixture extends View {
  render() {
    return v_flex()
      .size_full()
      .items_center()
      .justify_center()
      .bg("#f5f5f4")
      .child(
        new Dialog("fixture-326-dialog", "Open dialog", () => {})
          .title("Fixture dialog")
          .w(240)
          .h(400)
          .content(div().w(1400).h(900).bg("#ff00ff")),
      );
  }
}
