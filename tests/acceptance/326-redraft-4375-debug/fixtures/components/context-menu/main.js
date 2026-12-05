import { View, div, Popup, v_flex } from "@deepbuild/panel";

export default class ContextMenuFixture extends View {
  init() {
    this.open = false;
  }

  render() {
    const trigger = div()
      .id("fixture-326-context-trigger")
      .w(240)
      .h(400)
      .bg("#e7e5e4")
      .child("Right-click here")
      .on_mouse_down("right", (_event, cx) => {
        this.open = true;
        cx.notify();
      });
    let menu = Popup.new("fixture-326-context-menu", trigger).anchor("top_left");
    if (this.open) menu = menu.content(div().w(1400).h(900).bg("#ff00ff"));
    return v_flex().size_full().items_center().justify_center().bg("#f5f5f4").child(menu);
  }
}
