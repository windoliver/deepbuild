import { View, div } from "@deepbuild/panel";

export default class Fetched extends View {
  render() {
    return div().size_full().child("fetched dependency fixture");
  }
}
