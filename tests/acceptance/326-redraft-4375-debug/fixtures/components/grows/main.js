import { View, div } from "@deepbuild/panel";

export default class Grows extends View {
  init(_props, cx) {
    this.width = 260;
    cx.timer.every(16, (cx) => {
      this.width += 40;
      cx.notify();
    });
  }

  render() {
    return div().w(this.width).h_full().bg("#ff00ff").child("grows toward the card");
  }
}
