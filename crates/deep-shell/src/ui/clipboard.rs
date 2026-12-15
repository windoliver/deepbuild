#[cfg(target_os = "macos")]
pub(crate) fn write(text: &str) {
    use objc2_app_kit::{NSPasteboard, NSPasteboardTypeString};
    use objc2_foundation::NSString;
    let board = NSPasteboard::generalPasteboard();
    board.clearContents();
    unsafe { board.setString_forType(&NSString::from_str(text), NSPasteboardTypeString) };
}

#[cfg(target_os = "macos")]
pub(crate) fn read() -> Option<String> {
    use objc2_app_kit::{NSPasteboard, NSPasteboardTypeString};
    let board = NSPasteboard::generalPasteboard();
    unsafe { board.stringForType(NSPasteboardTypeString) }.map(|s| s.to_string())
}

#[cfg(not(target_os = "macos"))]
pub(crate) fn write(_: &str) {}

#[cfg(not(target_os = "macos"))]
pub(crate) fn read() -> Option<String> {
    None
}
