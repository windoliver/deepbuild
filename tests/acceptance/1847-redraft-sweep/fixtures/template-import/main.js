import { View, div } from "@deepbuild/panel";

export default class Panel extends View {
  render() {
    return div().size_full().child("template import");
  }

  later() {
    return import(`gpui-component`);
  }
}
