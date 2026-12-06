use accesskit::{Node, NodeId, Role, TreeId, TreeInfo, TreeUpdate};

use crate::layout::Rect;
use crate::shell::{Shell, ViewId};

pub const ROW_IDS_FROM: u64 = 1 << 32;

pub fn node_id(view: ViewId) -> NodeId {
    NodeId(match view {
        ViewId::Root => 1,
        ViewId::List => 2,
        ViewId::Page => 3,
        ViewId::Card => 4,
        ViewId::Input => 5,
        ViewId::Row(id) => ROW_IDS_FROM + id,
    })
}

pub fn element_id(view: ViewId) -> String {
    match view {
        ViewId::Root => "window".into(),
        ViewId::List => "list".into(),
        ViewId::Page => "page".into(),
        ViewId::Card => "card".into(),
        ViewId::Input => "box".into(),
        ViewId::Row(id) => format!("row/{id}"),
    }
}

fn bounds(rect: Rect, scale: f64) -> accesskit::Rect {
    accesskit::Rect::new(
        f64::from(rect.x) * scale,
        f64::from(rect.y) * scale,
        f64::from(rect.right()) * scale,
        f64::from(rect.bottom()) * scale,
    )
}

fn node(role: Role, view: ViewId, label: &str, rect: Rect, scale: f64) -> Node {
    let mut node = Node::new(role);
    node.set_author_id(element_id(view));
    node.set_label(label);
    node.set_bounds(bounds(rect, scale));
    node
}

pub fn tree(shell: &Shell, scale: f64) -> TreeUpdate {
    let r = shell.regions();
    let rows = shell.rows();
    let mut nodes = Vec::with_capacity(rows.len() + 5);
    let mut list = node(Role::List, ViewId::List, "Sessions", r.list, scale);
    list.set_size_of_set(rows.len());
    list.set_children(
        rows.iter()
            .map(|row| node_id(ViewId::Row(row.id)))
            .collect::<Vec<_>>(),
    );
    for (index, row) in rows.iter().enumerate() {
        let view = ViewId::Row(row.id);
        let mut item = node(
            Role::ListItem,
            view,
            &format!("{}, {}", row.title, row.state),
            shell.row_rect(index),
            scale,
        );
        item.set_position_in_set(index + 1);
        item.set_size_of_set(rows.len());
        item.set_row_index(index);
        if shell.selected() == Some(index) {
            item.set_selected(true);
        }
        nodes.push((node_id(view), item));
    }
    let card = node(Role::Dialog, ViewId::Card, "Question", r.card, scale);
    let input = node(Role::TextInput, ViewId::Input, "Box", r.input, scale);
    let mut page = node(Role::Group, ViewId::Page, "Page", r.page, scale);
    page.set_children(vec![node_id(ViewId::Card), node_id(ViewId::Input)]);
    let mut root = node(Role::Window, ViewId::Root, "DeepBuild", r.window, scale);
    root.set_children(vec![node_id(ViewId::List), node_id(ViewId::Page)]);
    nodes.push((node_id(ViewId::List), list));
    nodes.push((node_id(ViewId::Card), card));
    nodes.push((node_id(ViewId::Input), input));
    nodes.push((node_id(ViewId::Page), page));
    nodes.push((node_id(ViewId::Root), root));
    let mut info = TreeInfo::new(node_id(ViewId::Root));
    info.toolkit_name = Some("deep-shell".into());
    TreeUpdate {
        nodes,
        tree: Some(info),
        tree_id: TreeId::ROOT,
        focus: node_id(ViewId::Root),
    }
}
