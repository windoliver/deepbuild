use super::code;

#[test]
fn a_key_held_with_shift_is_the_key_its_plain_press_is() {
    let read = |stroke: &str| code(stroke).unwrap_or_default();
    assert_eq!(
        ["i", "shift-i", "shift-space"].map(read),
        ["KeyI", "KeyI", "Space"]
    );
}
