// Copyright 2023 The AccessKit Authors. All rights reserved.
// Licensed under the Apache License, Version 2.0 (found in
// the LICENSE-APACHE file) or the MIT license (found in
// the LICENSE-MIT file), at your option.

use std::ffi::CStr;
use std::ptr::null_mut;

use objc2::ffi::class_addMethod;
use objc2::runtime::{AnyClass, AnyObject, Imp, Sel};
use objc2::{msg_send, sel};
use objc2_app_kit::NSWindow;

extern "C-unwind" fn focus_forwarder(this: &NSWindow, _cmd: Sel) -> *mut AnyObject {
    this.contentView().map_or_else(null_mut, |view| unsafe {
        msg_send![&*view, accessibilityFocusedUIElement]
    })
}

pub(crate) unsafe fn add_focus_forwarder_to_window_class(class_name: &CStr) {
    let class = AnyClass::get(class_name).unwrap();
    let forwarder: extern "C-unwind" fn(&NSWindow, Sel) -> *mut AnyObject = focus_forwarder;
    let added = unsafe {
        class_addMethod(
            std::ptr::from_ref(class).cast_mut(),
            sel!(accessibilityFocusedUIElement),
            std::mem::transmute::<extern "C-unwind" fn(&NSWindow, Sel) -> *mut AnyObject, Imp>(
                forwarder,
            ),
            c"@@:".as_ptr(),
        )
    };
    assert!(
        added.as_bool(),
        "Failed to add method accessibilityFocusedUIElement"
    );
}
