// Copyright 2022 The AccessKit Authors. All rights reserved.
// Licensed under the Apache License, Version 2.0 (found in
// the LICENSE-APACHE file) or the MIT license (found in
// the LICENSE-MIT file), at your option.

use std::cell::RefCell;
use std::ffi::{c_void, CString};
use std::sync::Mutex;

use accesskit::{ActionHandler, ActivationHandler, TreeUpdate};
use objc2::ffi::{
    objc_getAssociatedObject, objc_setAssociatedObject, object_setClass,
    OBJC_ASSOCIATION_RETAIN_NONATOMIC,
};
use objc2::rc::Retained;
use objc2::runtime::{AnyClass, AnyObject, ClassBuilder, Sel};
use objc2::{define_class, msg_send, sel, AnyThread, DefinedClass};
use objc2_app_kit::NSView;
use objc2_foundation::{NSArray, NSObject, NSPoint};

use super::adapter::Adapter;
use super::event::QueuedEvents;

// cache: entries one per view class the shell subclasses, bytes two class pointers each
static SUBCLASSES: Mutex<Vec<(&'static AnyClass, &'static AnyClass)>> = Mutex::new(Vec::new());

static ASSOCIATED_OBJECT_KEY: u8 = 0;

fn associated_object_key() -> *const c_void {
    (&ASSOCIATED_OBJECT_KEY as *const u8).cast()
}

struct AssociatedObjectState {
    adapter: Adapter,
    activation_handler: Box<dyn ActivationHandler>,
}

struct AssociatedObjectIvars {
    state: RefCell<AssociatedObjectState>,
    prev_class: &'static AnyClass,
}

define_class!(
    #[unsafe(super(NSObject))]
    #[name = "DeepShellAccessSubclassState"]
    #[ivars = AssociatedObjectIvars]
    struct AssociatedObject;
);

impl AssociatedObject {
    fn new(
        adapter: Adapter,
        activation_handler: impl 'static + ActivationHandler,
        prev_class: &'static AnyClass,
    ) -> Retained<Self> {
        let state = RefCell::new(AssociatedObjectState {
            adapter,
            activation_handler: Box::new(activation_handler),
        });
        let this = Self::alloc().set_ivars(AssociatedObjectIvars { state, prev_class });

        unsafe { msg_send![super(this), init] }
    }
}

fn associated_object(view: &NSView) -> Option<&AssociatedObject> {
    unsafe {
        (objc_getAssociatedObject(view as *const NSView as *const _, associated_object_key())
            as *const AssociatedObject)
            .as_ref()
    }
}

fn runtime_class(view: &NSView) -> &'static AnyClass {
    let object: &AnyObject = view;
    object.class()
}

fn installed_subclass(view: &NSView) -> Option<(&'static AnyClass, &'static AnyClass)> {
    let subclasses = SUBCLASSES.lock().unwrap();
    let mut class: Option<&AnyClass> = Some(runtime_class(view));
    while let Some(current) = class {
        if let Some(entry) = subclasses
            .iter()
            .find(|entry| std::ptr::eq(entry.1, current))
        {
            return Some(*entry);
        }
        class = current.superclass();
    }
    None
}

fn prev_class(view: &NSView) -> &'static AnyClass {
    installed_subclass(view).unwrap().0
}

unsafe extern "C-unwind" fn superclass(this: &NSView, _cmd: Sel) -> Option<&AnyClass> {
    let prev_class = match associated_object(this) {
        Some(associated) => associated.ivars().prev_class,
        None => prev_class(this),
    };
    prev_class.superclass()
}

unsafe extern "C-unwind" fn children(this: &NSView, _cmd: Sel) -> *mut NSArray<NSObject> {
    let Some(associated) = associated_object(this) else {
        return unsafe { msg_send![super(this, prev_class(this)), accessibilityChildren] };
    };
    let mut state = associated.ivars().state.borrow_mut();
    let state_mut = &mut *state;
    state_mut
        .adapter
        .view_children(&mut *state_mut.activation_handler)
}

unsafe extern "C-unwind" fn focus(this: &NSView, _cmd: Sel) -> *mut NSObject {
    let Some(associated) = associated_object(this) else {
        return unsafe { msg_send![super(this, prev_class(this)), accessibilityFocusedUIElement] };
    };
    let mut state = associated.ivars().state.borrow_mut();
    let state_mut = &mut *state;
    state_mut.adapter.focus(&mut *state_mut.activation_handler)
}

unsafe extern "C-unwind" fn hit_test(this: &NSView, _cmd: Sel, point: NSPoint) -> *mut NSObject {
    let Some(associated) = associated_object(this) else {
        return unsafe { msg_send![super(this, prev_class(this)), accessibilityHitTest: point] };
    };
    let mut state = associated.ivars().state.borrow_mut();
    let state_mut = &mut *state;
    state_mut
        .adapter
        .hit_test(point, &mut *state_mut.activation_handler)
}

fn subclass_of(prev_class: &'static AnyClass) -> &'static AnyClass {
    let mut subclasses = SUBCLASSES.lock().unwrap();
    match subclasses
        .iter()
        .find(|entry| std::ptr::eq(entry.0, prev_class))
    {
        Some(entry) => entry.1,
        None => {
            let name = CString::new(format!(
                "DeepShellAccessSubclassOf{}",
                prev_class.name().to_string_lossy()
            ))
            .unwrap();
            let mut builder = ClassBuilder::new(&name, prev_class).unwrap();
            unsafe {
                builder.add_method(
                    sel!(superclass),
                    superclass as unsafe extern "C-unwind" fn(_, _) -> _,
                );
                builder.add_method(
                    sel!(accessibilityChildren),
                    children as unsafe extern "C-unwind" fn(_, _) -> _,
                );
                builder.add_method(
                    sel!(accessibilityFocusedUIElement),
                    focus as unsafe extern "C-unwind" fn(_, _) -> _,
                );
                builder.add_method(
                    sel!(accessibilityHitTest:),
                    hit_test as unsafe extern "C-unwind" fn(_, _, _) -> _,
                );
            }
            let class = builder.register();
            subclasses.push((prev_class, class));
            class
        }
    }
}

pub(crate) struct SubclassingAdapter {
    view: Retained<NSView>,
    associated: Retained<AssociatedObject>,
}

impl SubclassingAdapter {
    pub(crate) fn new(
        retained_view: Retained<NSView>,
        activation_handler: impl 'static + ActivationHandler,
        action_handler: impl 'static + ActionHandler,
    ) -> Self {
        let view = Retained::as_ptr(&retained_view) as *mut NSView;
        if !unsafe {
            objc_getAssociatedObject(view as *const NSView as *const _, associated_object_key())
        }
        .is_null()
        {
            panic!("subclassing adapter already instantiated on view {view:?}");
        }
        let installed = installed_subclass(&retained_view);
        if installed.is_none() {
            let reported_class: &AnyClass = unsafe { msg_send![&*retained_view, class] };
            let actual_class = runtime_class(&retained_view);
            if !std::ptr::eq(reported_class, actual_class) {
                panic!(
                    "view {view:?} is already observed with key-value observing (its class {:?} reports itself as {:?}); create the subclassing adapter before anything observes the view",
                    actual_class.name(),
                    reported_class.name()
                );
            }
        }
        let adapter = Adapter::new(&retained_view, false, action_handler);
        let (prev_class, subclass) = installed.unwrap_or_else(|| {
            let prev_class = runtime_class(&retained_view);
            (prev_class, subclass_of(prev_class))
        });
        let associated = AssociatedObject::new(adapter, activation_handler, prev_class);
        unsafe {
            objc_setAssociatedObject(
                view as *mut _,
                associated_object_key(),
                Retained::as_ptr(&associated) as *mut _,
                OBJC_ASSOCIATION_RETAIN_NONATOMIC,
            )
        };
        if installed.is_none() {
            unsafe { object_setClass(view as *mut _, subclass) };
        }
        Self {
            view: retained_view,
            associated,
        }
    }

    pub(crate) fn update_if_active(
        &mut self,
        update_factory: impl FnOnce() -> TreeUpdate,
    ) -> Option<QueuedEvents> {
        let mut state = self.associated.ivars().state.borrow_mut();
        state.adapter.update_if_active(update_factory)
    }

    pub(crate) fn update_view_focus_state(&mut self, is_focused: bool) -> Option<QueuedEvents> {
        let mut state = self.associated.ivars().state.borrow_mut();
        state.adapter.update_view_focus_state(is_focused)
    }
}

impl Drop for SubclassingAdapter {
    fn drop(&mut self) {
        let prev_class = self.associated.ivars().prev_class;
        let view = Retained::as_ptr(&self.view) as *mut NSView;
        unsafe {
            objc_setAssociatedObject(
                view as *mut _,
                associated_object_key(),
                std::ptr::null_mut(),
                OBJC_ASSOCIATION_RETAIN_NONATOMIC,
            )
        };
        let is_our_subclass = SUBCLASSES
            .lock()
            .unwrap()
            .iter()
            .any(|entry| std::ptr::eq(entry.1, runtime_class(&self.view)));
        if is_our_subclass {
            unsafe { object_setClass(view as *mut _, prev_class) };
        }
    }
}
