import { View, div, v_flex } from "@deepbuild/panel";

export default class Refused extends View {
  init() {
    if (typeof fetch === "function") fetch("http://127.0.0.1:9/refused-1454").catch(() => {});
  }

  render() {
    return v_flex()
      .id("refused")
      .size_full()
      .p(8)
      .gap(8)
      .bg("#fef3c7")
      .child(div().text_color("#7c2d12").child("Refused overlay panel"));
  }
}
