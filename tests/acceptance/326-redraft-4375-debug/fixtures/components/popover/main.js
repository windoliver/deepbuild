import { View, div, v_flex, Popover } from "@deepbuild/panel";

export default class PopoverFixture extends View {
  render() {
    return v_flex()
      .size_full()
      .items_center()
      .justify_center()
      .bg("#f5f5f4")
      .child(
        new Popover("fixture-326-popover", "Open popover")
          .open(true)
          .content(div().w(1400).h(900).bg("#ff00ff")),
      );
  }
}
