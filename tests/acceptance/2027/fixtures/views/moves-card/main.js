import { View, div, DockArea, v_flex, needs_you } from "@deepbuild/panel";

class NeedsYou extends View {
  init() {
    this.inbox = needs_you();
    this.drawn = 0;
  }

  render() {
    this.drawn += 1;
    return v_flex()
      .w(this.drawn % 2 === 0 ? 240 : 420)
      .h_full()
      .p(8)
      .child(div().h(32).font_semibold().child("Asks for you"))
      .children(this.inbox.asks.map((ask) => div().id(ask.handle).role("button").h(32).child(ask.question)));
  }
}

export default class Panel extends View {
  init() {
    DockArea.register_panel("needs-you", NeedsYou);
  }

  render() {
    return div();
  }
}
