import { View, div } from "@deepbuild/panel";
import { later } from "./parts/loader.js";

export default class Panel extends View {
  render() {
    return div().size_full().child("computed import");
  }

  later() {
    return later();
  }
}
