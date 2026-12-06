import { View, div, v_flex } from "@deepbuild/panel";

export default class PointerOnly extends View {
  init(_props, cx) {
    this.refreshed = 0;
    this.handle = cx.focus_handle();
  }

  render() {
    const name = this.refreshed >= 0 ? "Refresh" : null;
    const bare = div()
      .id("refresh-control")
      .w(120)
      .h(28)
      .on_click((_event, cx) => {
        this.refreshed += 1;
        cx.notify();
      });
    const press = this.refreshed < 0 ? bare.track_focus(this.handle) : bare;
    return v_flex()
      .size_full()
      .child(div().child(`Refreshed ${this.refreshed}`))
      .child(name ? press.child(name) : press);
  }
}
