// Copyright Zed Industries, Inc.
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0

use std::cell::{Cell, RefCell};
use std::collections::hash_map::DefaultHasher;
use std::collections::HashMap;
use std::hash::{Hash, Hasher};

use accesskit::{Live, Node, NodeId, TextSelection, TreeUpdate};

#[derive(Clone, Debug, Default, PartialEq)]
pub struct ParentNode {
    pub(crate) text_selection: Option<TextSelection>,
    pub(crate) children: Option<Vec<NodeId>>,
    pub(crate) value: Option<String>,
    pub(crate) live: Option<Live>,
}

impl ParentNode {
    pub fn set_text_selection(&mut self, selection: TextSelection) {
        self.text_selection = Some(selection);
    }

    pub fn set_children(&mut self, children: Vec<NodeId>) {
        self.children = Some(children);
    }

    pub fn set_value(&mut self, value: impl Into<String>) {
        self.value = Some(value.into());
    }

    pub fn set_live(&mut self, live: Live) {
        self.live = Some(live);
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Synthetic {
    pub(crate) children: Vec<(NodeId, Node)>,
    pub(crate) parent: ParentNode,
}

pub struct A11ySubtreeBuilder {
    parent_id: NodeId,
    children: Vec<(NodeId, Node)>,
    parent: ParentNode,
}

impl A11ySubtreeBuilder {
    pub(crate) fn new(parent_id: NodeId) -> A11ySubtreeBuilder {
        A11ySubtreeBuilder {
            parent_id,
            children: Vec::new(),
            parent: ParentNode::default(),
        }
    }

    pub fn synthetic_node_id(&self, key: impl Hash) -> NodeId {
        let mut hasher = DefaultHasher::new();
        self.parent_id.0.hash(&mut hasher);
        key.hash(&mut hasher);
        NodeId(hasher.finish().max(2))
    }

    pub fn push_child(&mut self, id: NodeId, node: Node) {
        self.children.push((id, node));
    }

    pub fn parent_node(&mut self) -> &mut ParentNode {
        &mut self.parent
    }

    pub(crate) fn finish(self) -> Synthetic {
        Synthetic {
            children: self.children,
            parent: self.parent,
        }
    }
}

thread_local! {
    static ACTIVATIONS: Cell<u64> = const { Cell::new(0) };
    static LAST: RefCell<Option<TreeUpdate>> = const { RefCell::new(None) };
}

pub(crate) fn activations() -> u64 {
    ACTIVATIONS.with(Cell::get)
}

pub(crate) fn heard(update: &TreeUpdate) {
    LAST.with_borrow_mut(|last| *last = Some(update.clone()));
}

pub fn activate_accessibility() -> bool {
    ACTIVATIONS.with(|count| count.set(count.get() + 1));
    true
}

#[derive(Clone, Debug, PartialEq)]
pub struct TappedNode {
    pub id: u64,
    pub role: String,
    pub name: Option<String>,
    pub value: Option<String>,
    pub bounds: Option<[f64; 4]>,
    pub actions: Vec<String>,
    pub children: Vec<u64>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct TappedTree {
    pub focus: u64,
    pub nodes: Vec<TappedNode>,
}

pub fn accessibility_tree() -> Option<TappedTree> {
    LAST.with_borrow(|last| {
        let update = last.as_ref()?;
        let at: HashMap<NodeId, &Node> =
            update.nodes.iter().map(|(id, node)| (*id, node)).collect();
        let root = update.tree.as_ref()?.root;
        let mut nodes = Vec::new();
        let mut stack = vec![root];
        while let Some(id) = stack.pop() {
            let Some(node) = at.get(&id) else { continue };
            let mut actions: Vec<String> = ACTIONS
                .iter()
                .filter(|action| node.supports_action(**action))
                .map(|action| format!("{action:?}"))
                .collect();
            actions.sort();
            nodes.push(TappedNode {
                id: id.0,
                role: format!("{:?}", node.role()),
                name: node.label().map(str::to_owned),
                value: node.value().map(str::to_owned),
                bounds: node.bounds().map(|b| [b.x0, b.y0, b.width(), b.height()]),
                actions,
                children: node.children().iter().map(|c| c.0).collect(),
            });
            stack.extend(node.children().iter().rev());
        }
        Some(TappedTree {
            focus: update.focus.0,
            nodes,
        })
    })
}

const ACTIONS: [accesskit::Action; 22] = {
    use accesskit::Action::*;
    [
        Click,
        Focus,
        Blur,
        Collapse,
        Expand,
        CustomAction,
        Decrement,
        Increment,
        HideTooltip,
        ShowTooltip,
        ReplaceSelectedText,
        ScrollDown,
        ScrollLeft,
        ScrollRight,
        ScrollUp,
        ScrollIntoView,
        ScrollToPoint,
        SetScrollOffset,
        SetTextSelection,
        SetSequentialFocusNavigationStartingPoint,
        SetValue,
        ShowContextMenu,
    ]
};
