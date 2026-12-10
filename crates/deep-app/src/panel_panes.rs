use std::collections::HashMap;

use deep_shell::ui::*;

use crate::hosted::{styled, text_of, Rect};
use crate::panel_tree::{at, at_mut, child_key, number, Node, ROOT};

const PANE_NODES: usize = 64;

pub(crate) struct Pane {
    node: Node,
}

pub(crate) struct Panes {
    cut: HashMap<String, (Entity<Pane>, StyleRefinement)>,
}

pub(crate) enum Relabeled {
    InPane,
    Uncut,
    Resized,
}

fn placed(node: &Node, rect: Rect) -> StyleRefinement {
    let mut style = StyleRefinement::default()
        .w(px(rect[2] as f32))
        .h(px(rect[3] as f32))
        .flex_none();
    if node.op("absolute").is_some() {
        style = style.absolute();
        for (name, value) in &node.ops {
            match (*name, number(value).map(px)) {
                ("left", Some(value)) => style = style.left(value),
                ("top", Some(value)) => style = style.top(value),
                _ => {}
            }
        }
    }
    style
}

fn fixed(node: &Node) -> bool {
    ["w", "h"].iter().all(|name| node.op(name).is_some())
}

fn scrolls(node: &Node) -> bool {
    node.op("overflow_y_scroll").is_some() || node.children.iter().any(scrolls)
}

fn plain(node: &Node) -> Div {
    let mut el = styled(node);
    if let Some(text) = text_of(node) {
        el = el.child(text);
    }
    node.children
        .iter()
        .fold(el, |el, child| el.child(plain(child)))
}

impl Panes {
    pub(crate) fn of(tree: &Node, bounds: &[Option<Rect>], cx: &mut App) -> Option<Panes> {
        if scrolls(tree) || bounds.len() != tree.count() {
            return None;
        }
        let mut cut = HashMap::new();
        cut_at(tree, ROOT, bounds, &mut 0, &mut cut, cx)?;
        Some(Panes { cut })
    }

    fn pane_of<'a>(&self, key: &'a str) -> Option<(&Entity<Pane>, &'a str)> {
        let mut end = key.len();
        loop {
            if let Some((pane, _)) = self.cut.get(&key[..end]) {
                return Some((pane, &key[end..]));
            }
            end = key[..end].rfind('.')?;
        }
    }

    pub(crate) fn relabel(&self, tree: &Node, key: &str, text: &str, cx: &mut App) -> Relabeled {
        let Some((pane, rest)) = self.pane_of(key) else {
            return Relabeled::Uncut;
        };
        let parent = key.rfind('.').and_then(|end| at(tree, &key[..end]));
        if !parent.is_some_and(fixed) {
            return Relabeled::Resized;
        }
        pane.update(cx, |pane, cx| {
            let within = format!("{ROOT}{rest}");
            if let Some(node) = at_mut(&mut pane.node, &within) {
                node.text = Some(text.to_owned());
            }
            cx.notify();
        });
        Relabeled::InPane
    }

    pub(crate) fn element(&self, tree: &Node) -> AnyElement {
        self.drawn(tree, ROOT)
    }

    fn drawn(&self, node: &Node, key: &str) -> AnyElement {
        if let Some((pane, style)) = self.cut.get(key) {
            return pane.clone().cached(style.clone()).into_any_element();
        }
        let mut el = styled(node);
        if let Some(text) = text_of(node) {
            el = el.child(text);
        }
        for (index, child) in node.children.iter().enumerate() {
            el = el.child(self.drawn(child, &child_key(key, index)));
        }
        el.into_any_element()
    }
}

fn cut_at(
    node: &Node,
    key: &str,
    bounds: &[Option<Rect>],
    at: &mut usize,
    cut: &mut HashMap<String, (Entity<Pane>, StyleRefinement)>,
    cx: &mut App,
) -> Option<()> {
    let size = node.count();
    if size <= PANE_NODES && key != ROOT {
        let rect = (*bounds.get(*at)?)?;
        *at += size;
        let pane = cx.new(|_| Pane { node: node.clone() });
        cut.insert(key.to_owned(), (pane, placed(node, rect)));
        return Some(());
    }
    *at += 1;
    for (index, child) in node.children.iter().enumerate() {
        cut_at(child, &child_key(key, index), bounds, at, cut, cx)?;
    }
    Some(())
}

impl Render for Pane {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        plain(&self.node)
    }
}
