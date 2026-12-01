import { View, div } from "@deepbuild/panel";

const toolkit = ["gpui", "component"].join("-");

export default class Panel extends View {
  render() {
    return div().size_full().child("computed require");
  }

  later() {
    return require(toolkit);
  }
}
