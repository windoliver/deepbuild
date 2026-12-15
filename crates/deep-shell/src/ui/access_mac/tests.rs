use std::rc::Rc;

use accesskit::{
    ActionHandler, ActionRequest, Live, Node, NodeId, Role, TreeId, TreeInfo, TreeUpdate,
};
use accesskit_consumer::Tree;
use objc2::rc::{Retained, Weak};
use objc2::runtime::Sel;
use objc2::{msg_send, sel};
use objc2_foundation::{ns_string, NSInteger, NSString};

use super::context::{ActionHandlerWrapper, Context};
use super::node::PlatformNode;

struct Ignored;

impl ActionHandler for Ignored {
    fn do_action(&mut self, _: ActionRequest) {}
}

fn node(role: Role, label: &str) -> Node {
    let mut node = Node::new(role);
    node.set_label(label.to_string());
    node
}

fn context_of(children: Vec<Node>) -> Rc<Context> {
    let ids: Vec<NodeId> = (0..children.len() as u64).map(|i| NodeId(i + 2)).collect();
    let mut window = Node::new(Role::Window);
    window.set_children(ids.clone());
    let mut nodes: Vec<(NodeId, Node)> = ids.into_iter().zip(children).collect();
    nodes.push((NodeId(1), window));
    let update = TreeUpdate {
        nodes,
        tree: Some(TreeInfo::new(NodeId(1))),
        tree_id: TreeId::ROOT,
        focus: NodeId(1),
    };
    Context::new(
        Weak::default(),
        Tree::new(update, false),
        Rc::new(ActionHandlerWrapper::new(Ignored)),
    )
}

fn platform_nodes(context: &Rc<Context>) -> Vec<Retained<PlatformNode>> {
    let ids: Vec<_> = context
        .tree
        .borrow()
        .state()
        .root()
        .children()
        .map(|child| child.id())
        .collect();
    ids.into_iter()
        .map(|id| PlatformNode::new(Rc::downgrade(context), id))
        .collect()
}

fn allows(node: &PlatformNode, selector: Sel) -> bool {
    unsafe { msg_send![node, isAccessibilitySelectorAllowed: selector] }
}

fn ax_index(node: &PlatformNode) -> NSInteger {
    unsafe { msg_send![node, accessibilityIndex] }
}

fn aria_live(node: &PlatformNode) -> Option<String> {
    let value: Option<Retained<NSString>> =
        unsafe { msg_send![node, accessibilityAttributeValue: ns_string!("AXARIALive")] };
    value.map(|value| value.to_string())
}

#[test]
fn a_row_reads_its_row_index_as_its_ax_index_and_a_row_without_one_offers_none() {
    let mut indexed = node(Role::Row, "session 8");
    indexed.set_row_index(7);
    let context = context_of(vec![indexed, node(Role::Row, "header")]);
    let nodes = platform_nodes(&context);
    assert_eq!(ax_index(&nodes[0]), 7);
    assert!(allows(&nodes[0], sel!(accessibilityIndex)));
    assert!(!allows(&nodes[1], sel!(accessibilityIndex)));
}

#[test]
fn a_live_region_reads_its_own_politeness_as_ax_aria_live() {
    let live = |politeness: Live| {
        let mut status = node(Role::Status, "saved");
        status.set_live(politeness);
        status
    };
    let context = context_of(vec![
        live(Live::Polite),
        live(Live::Assertive),
        live(Live::Off),
        node(Role::Status, "quiet"),
    ]);
    let nodes = platform_nodes(&context);
    let read: Vec<Option<String>> = nodes.iter().map(|n| aria_live(n)).collect();
    assert_eq!(
        read,
        [
            Some("polite".to_string()),
            Some("assertive".to_string()),
            None,
            None
        ]
    );
    let offered: Vec<bool> = nodes
        .iter()
        .map(|n| allows(n, sel!(accessibilityAttributeValue:)))
        .collect();
    assert_eq!(offered, [true, true, true, false]);
}
