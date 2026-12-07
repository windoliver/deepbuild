import { View, div } from "@deepbuild/panel";

const hex = (pair) => `#${pair.repeat(3)}`;

export default class TextColorOnly extends View {
  render() {
    return div().size_full().text_color(hex("cc")).child("Status");
  }
}
