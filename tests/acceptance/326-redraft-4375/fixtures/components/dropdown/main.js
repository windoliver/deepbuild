import { View, v_flex, DropdownMenu } from "@deepbuild/panel";

const LONG = "an item long enough to run well past the sidebar slot it opened from, over the card";

export default class DropdownFixture extends View {
  render() {
    let menu = new DropdownMenu("fixture-326-dropdown", "Open menu").w(240).h(400);
    for (let index = 0; index < 24; index += 1) menu = menu.item(`${index + 1}: ${LONG}`, () => {});
    return v_flex().size_full().items_center().justify_center().bg("#f5f5f4").child(menu);
  }
}
