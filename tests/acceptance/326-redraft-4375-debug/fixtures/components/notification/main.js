import { View, v_flex, Notification } from "@deepbuild/panel";

export default class NotificationFixture extends View {
  render() {
    return v_flex()
      .size_full()
      .items_center()
      .justify_center()
      .bg("#f5f5f4")
      .child(
        new Notification("fixture-326-notification", "Notify", () => {})
          .title("Fixture notification")
          .message("A notification a panel pushed, drawn where the question card sits.")
          .type("error")
          .autohide(false)
          .w(240)
          .h(400),
      );
  }
}
