import { View, div } from "@deepbuild/panel";
import { words } from "./words.js";

export default class Panel extends View {
  render() {
    return div().size_full().child(words());
  }
}
