// Copyright 2022 The AccessKit Authors. All rights reserved.
// Licensed under the Apache License, Version 2.0 (found in
// the LICENSE-APACHE file) or the MIT license (found in
// the LICENSE-MIT file), at your option.

use std::cell::RefCell;
use std::collections::HashMap;
use std::rc::Rc;

use accesskit::{ActionHandler, ActionRequest};
use accesskit_consumer::{FullNodeId, Tree};
use objc2::rc::{Retained, Weak};
use objc2_app_kit::{
    NSAccessibilityPostNotification, NSAccessibilityUIElementDestroyedNotification, NSView,
};

use super::node::PlatformNode;

pub(super) trait ActionHandlerNoMut {
    fn do_action(&self, request: ActionRequest);
}

pub(super) struct ActionHandlerWrapper<H: ActionHandler>(RefCell<H>);

impl<H: 'static + ActionHandler> ActionHandlerWrapper<H> {
    pub(super) fn new(inner: H) -> Self {
        Self(RefCell::new(inner))
    }
}

impl<H: ActionHandler> ActionHandlerNoMut for ActionHandlerWrapper<H> {
    fn do_action(&self, request: ActionRequest) {
        self.0.borrow_mut().do_action(request)
    }
}

pub(super) struct Context {
    pub(super) view: Weak<NSView>,
    pub(super) tree: RefCell<Tree>,
    pub(super) action_handler: Rc<dyn ActionHandlerNoMut>,
    platform_nodes: RefCell<HashMap<FullNodeId, Retained<PlatformNode>>>,
}

impl Context {
    pub(super) fn new(
        view: Weak<NSView>,
        tree: Tree,
        action_handler: Rc<dyn ActionHandlerNoMut>,
    ) -> Rc<Self> {
        Rc::new(Self {
            view,
            tree: RefCell::new(tree),
            action_handler,
            platform_nodes: RefCell::new(HashMap::new()),
        })
    }

    pub(super) fn get_or_create_platform_node(
        self: &Rc<Self>,
        id: FullNodeId,
    ) -> Retained<PlatformNode> {
        let mut platform_nodes = self.platform_nodes.borrow_mut();
        if let Some(result) = platform_nodes.get(&id) {
            return result.clone();
        }

        let result = PlatformNode::new(Rc::downgrade(self), id);
        platform_nodes.insert(id, result.clone());
        result
    }

    pub(super) fn remove_platform_node(&self, id: FullNodeId) -> Option<Retained<PlatformNode>> {
        let mut platform_nodes = self.platform_nodes.borrow_mut();
        platform_nodes.remove(&id)
    }

    pub(super) fn do_action(&self, request: ActionRequest) {
        self.action_handler.do_action(request);
    }
}

impl Drop for Context {
    fn drop(&mut self) {
        let platform_nodes = self.platform_nodes.borrow();
        for platform_node in platform_nodes.values() {
            unsafe {
                NSAccessibilityPostNotification(
                    platform_node,
                    NSAccessibilityUIElementDestroyedNotification,
                )
            };
        }
    }
}
