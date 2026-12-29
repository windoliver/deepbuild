import { View, div, DockArea, v_flex, needs_you } from "@deepbuild/panel";

class NeedsYou extends View {
  init() {
    this.inbox = needs_you();
  }

  render() {
    return v_flex()
      .size_full()
      .p(8)
      .child(div().h(32).font_semibold().child("Asks for you"))
      .children(
        this.inbox.asks.map((ask, at) =>
          div()
            .id(ask.handle)
            .role("button")
            .h(32)
            .child(ask.question)
            .child(div().id(`approve-${at}`).role("button").child("Approve").on_click(() => this.inbox.answer(ask.handle, "yes"))),
        ),
      );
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
