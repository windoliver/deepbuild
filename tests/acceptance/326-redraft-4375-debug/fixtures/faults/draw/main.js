import { View, div } from "@deepbuild/panel";

export default class Draw extends View {
  render() {
    return div()
      .size_full()
      .relative()
      .bg("#f5f5f4")
      .child("draw fixture")
      .child(div().absolute().left(300).top(40).w(600).h(920).bg("#ff00ff"));
  }
}
