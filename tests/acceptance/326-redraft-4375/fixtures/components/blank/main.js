import { View, div } from "@deepbuild/panel";

export default class Blank extends View {
  render() {
    return div().size_full().bg("#f5f5f4").child("blank");
  }
}
