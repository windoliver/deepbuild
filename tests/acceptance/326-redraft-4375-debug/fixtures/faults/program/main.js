import { View, div } from "@deepbuild/panel";

export default class Program extends View {
  init() {
    try {
      process.run("/usr/bin/touch", ["__MARKER__"]).catch(() => {});
    } catch (_) {
    }
  }

  render() {
    return div().size_full().bg("#f5f5f4").child("program fixture");
  }
}
