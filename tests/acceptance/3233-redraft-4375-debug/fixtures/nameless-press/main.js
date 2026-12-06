import { View, div, v_flex } from "@deepbuild/panel";

export default class NamelessPress extends View {
  init(_props, cx) {
    this.refreshed = 0;
    this.handle = cx.focus_handle();
  }

  render() {
    const name = this.refreshed < 0 ? "Refresh" : null;
    const press = div()
      .id("refresh-control")
      .w(120)
      .h(28)
      .track_focus(this.handle)
      .on_click((_event, cx) => {
        this.refreshed += 1;
        cx.notify();
      });
    return v_flex()
      .size_full()
      .child(div().child(`Refreshed ${this.refreshed}`))
      .child(name ? press.child(name) : press);
  }
}
