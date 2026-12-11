import { View, div, v_flex } from "@deepbuild/panel";

export default class Stocks extends View {
  init(props) {
    this.page = props && props.page ? props.page : null;
  }

  render(cx) {
    const symbol = this.page && this.page.params ? this.page.params.symbol : undefined;
    const text = this.page ? `Stock page: ${symbol ?? "(none)"}` : "Watchlist";
    return v_flex()
      .id("stocks")
      .size_full()
      .p(8)
      .bg(cx.theme().colors.background)
      .text_color(cx.theme().colors.foreground)
      .child(div().child(text));
  }
}
