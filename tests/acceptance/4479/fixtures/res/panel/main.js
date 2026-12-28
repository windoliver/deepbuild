import { View, div } from "gpui-kit";
import { v_flex } from "gpui-base";

export default class Board extends View {
  init(props) {
    this.values = props && props.values ? props.values : [];
  }

  render(cx) {
    return v_flex().id("board").size_full().p(8).child(div().child(this.values.map((v) => `${v.handle}: ${v.shown}`).join("\n")));
  }
}
