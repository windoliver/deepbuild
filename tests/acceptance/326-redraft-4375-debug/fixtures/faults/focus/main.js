import { View, div } from "@deepbuild/panel";

export default class Focus extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    cx.timer.after(1, () => {
      this.handle.focus();
    });
  }

  render() {
    return div()
      .id("focus-fixture")
      .size_full()
      .bg("#f5f5f4")
      .track_focus(this.handle)
      .child("focus fixture");
  }
}
