import { View, div } from "@deepbuild/panel";

const hex = (pair) => `#${pair.repeat(3)}`;

export default class FaintText extends View {
  render() {
    return div().size_full().bg(hex("ff")).text_color(hex("9a")).child("Status");
  }
}
