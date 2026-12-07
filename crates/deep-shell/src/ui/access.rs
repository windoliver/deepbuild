use accesskit::{Live, Node, NodeId, Rect, Role, Toggled, TreeId, TreeInfo, TreeUpdate};

use super::window::AccessNode;

pub const WINDOW_NODE: NodeId = NodeId(1);

pub fn node_id(id: &str) -> NodeId {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in id.bytes() {
        hash ^= u64::from(byte);
        hash = hash.wrapping_mul(0x0100_0000_01b3);
    }
    NodeId(hash.max(2))
}

fn ids(nodes: &[AccessNode]) -> Vec<NodeId> {
    let mut seen = std::collections::HashSet::new();
    nodes
        .iter()
        .enumerate()
        .map(|(index, node)| {
            let mut id = match &node.id {
                Some(id) => node_id(id),
                None => node_id(&format!("#{index}")),
            };
            while !seen.insert(id) || id == WINDOW_NODE {
                id = NodeId(id.0.wrapping_add(1).max(2));
            }
            id
        })
        .collect()
}

fn rect(node: &AccessNode, scale: f64) -> Rect {
    let b = node.bounds;
    Rect::new(
        f64::from(b.origin.x.0) * scale,
        f64::from(b.origin.y.0) * scale,
        f64::from((b.origin.x + b.size.width).0) * scale,
        f64::from((b.origin.y + b.size.height).0) * scale,
    )
}

fn built(node: &AccessNode, scale: f64) -> Node {
    let mut out = Node::new(node.role.unwrap_or(Role::GenericContainer));
    if let Some(id) = &node.id {
        out.set_author_id(id.clone());
    }
    if let Some(label) = &node.label {
        out.set_label(label.clone());
    }
    if let Some(value) = &node.value {
        out.set_value(value.clone());
    }
    if let Some(placeholder) = &node.placeholder {
        out.set_placeholder(placeholder.clone());
    }
    if let Some(selected) = node.selected {
        out.set_selected(selected);
    }
    if let Some(expanded) = node.expanded {
        out.set_expanded(expanded);
    }
    if node.disabled {
        out.set_disabled();
    }
    match node.live.as_deref() {
        Some("assertive") => out.set_live(Live::Assertive),
        Some("polite") => out.set_live(Live::Polite),
        Some(_) => out.set_live(Live::Off),
        None => {}
    }
    if let Some(position) = node.position_in_set {
        out.set_position_in_set(position);
    }
    if let Some(size) = node.size_of_set {
        out.set_size_of_set(size);
    }
    if let Some(row) = node.row_index {
        out.set_row_index(row);
    }
    if node.role == Some(Role::CheckBox) || node.role == Some(Role::Switch) {
        if let Some(selected) = node.selected {
            out.set_toggled(if selected {
                Toggled::True
            } else {
                Toggled::False
            });
        }
    }
    if node.focusable {
        out.add_action(accesskit::Action::Focus);
    }
    out.add_action(accesskit::Action::Click);
    out.set_bounds(rect(node, scale));
    out
}

pub fn tree(title: &str, nodes: &[AccessNode], scale: f64) -> TreeUpdate {
    let ids = ids(nodes);
    let mut children: Vec<Vec<NodeId>> = vec![Vec::new(); nodes.len()];
    let mut roots = Vec::new();
    for (index, node) in nodes.iter().enumerate() {
        match node.parent {
            Some(parent) if parent < nodes.len() => children[parent].push(ids[index]),
            _ => roots.push(ids[index]),
        }
    }
    let mut focus = WINDOW_NODE;
    let mut out = Vec::with_capacity(nodes.len() + 1);
    let mut synthetic = Vec::new();
    for (index, node) in nodes.iter().enumerate() {
        let mut built = built(node, scale);
        let mut kids = std::mem::take(&mut children[index]);
        if let Some(extra) = &node.synthetic {
            match &extra.parent.children {
                Some(own) => kids.extend(own.iter().copied()),
                None => kids.extend(extra.children.iter().map(|(id, _)| *id)),
            }
            synthetic.extend(extra.children.iter().cloned());
            if let Some(selection) = extra.parent.text_selection {
                built.set_text_selection(selection);
            }
            if let Some(value) = &extra.parent.value {
                built.set_value(value.clone());
            }
            if let Some(live) = extra.parent.live {
                built.set_live(live);
            }
        }
        built.set_children(kids);
        if node.focused {
            focus = ids[index];
        }
        out.push((ids[index], built));
    }
    out.extend(synthetic);
    for (index, node) in nodes.iter().enumerate() {
        if let Some(descendant) = node.active_descendant.as_deref().filter(|d| !d.is_empty()) {
            out[index].1.set_active_descendant(node_id(descendant));
        }
    }
    let mut window = Node::new(Role::Window);
    window.set_label(title.to_string());
    window.set_children(roots);
    out.push((WINDOW_NODE, window));
    let mut info = TreeInfo::new(WINDOW_NODE);
    info.toolkit_name = Some("deep-shell".into());
    TreeUpdate {
        nodes: out,
        tree: Some(info),
        tree_id: TreeId::ROOT,
        focus,
    }
}

pub fn node_at(nodes: &[AccessNode], target: NodeId) -> Option<&AccessNode> {
    let ids = ids(nodes);
    ids.iter().position(|id| *id == target).map(|i| &nodes[i])
}
