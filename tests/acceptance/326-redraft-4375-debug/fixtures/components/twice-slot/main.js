import { View, div } from "@deepbuild/panel";

export default class TwiceSlot extends View {
  render() {
    return div().w(520).h_full().bg("#ff00ff").child("twice its slot");
  }
}
