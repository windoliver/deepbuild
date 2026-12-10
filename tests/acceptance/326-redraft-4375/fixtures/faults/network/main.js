import { View, div } from "@deepbuild/panel";

export default class Network extends View {
  init() {
    try {
      fetch("http://127.0.0.1:__PORT__/panel-326").catch(() => {});
    } catch (_) {
    }
  }

  render() {
    return div().size_full().bg("#f5f5f4").child("network fixture");
  }
}
