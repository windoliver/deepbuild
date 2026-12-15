use taffy::{compute_leaf_layout, NodeId, TaffyTree};

use super::app::App;
use super::geometry::{px, Bounds, Pixels, Point, Size};
use super::window::Window;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct LayoutId(NodeId);

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum AvailableSpace {
    Definite(Pixels),
    MinContent,
    MaxContent,
}

impl From<Pixels> for AvailableSpace {
    fn from(p: Pixels) -> Self {
        AvailableSpace::Definite(p)
    }
}

impl AvailableSpace {
    pub fn min_size() -> Size<AvailableSpace> {
        Size {
            width: AvailableSpace::MinContent,
            height: AvailableSpace::MinContent,
        }
    }

    fn to_taffy(self) -> taffy::AvailableSpace {
        match self {
            AvailableSpace::Definite(p) => taffy::AvailableSpace::Definite(p.0),
            AvailableSpace::MinContent => taffy::AvailableSpace::MinContent,
            AvailableSpace::MaxContent => taffy::AvailableSpace::MaxContent,
        }
    }

    fn from_taffy(a: taffy::AvailableSpace) -> Self {
        match a {
            taffy::AvailableSpace::Definite(p) => AvailableSpace::Definite(px(p)),
            taffy::AvailableSpace::MinContent => AvailableSpace::MinContent,
            taffy::AvailableSpace::MaxContent => AvailableSpace::MaxContent,
        }
    }
}

pub type Measure = Box<
    dyn FnMut(Size<Option<Pixels>>, Size<AvailableSpace>, &mut Window, &mut App) -> Size<Pixels>,
>;

pub struct LayoutEngine {
    tree: TaffyTree<Measure>,
    children: Vec<NodeId>,
}

impl Default for LayoutEngine {
    fn default() -> Self {
        LayoutEngine {
            tree: TaffyTree::new(),
            children: Vec::new(),
        }
    }
}

impl LayoutEngine {
    pub fn clear(&mut self) {
        self.tree.clear();
    }

    pub fn node_count(&self) -> usize {
        self.tree.total_node_count()
    }

    pub fn request(
        &mut self,
        style: taffy::Style,
        children: impl IntoIterator<Item = LayoutId>,
    ) -> LayoutId {
        self.children.clear();
        self.children.extend(children.into_iter().map(|c| c.0));
        LayoutId(
            if self.children.is_empty() {
                self.tree.new_leaf(style)
            } else {
                self.tree.new_with_children(style, &self.children)
            }
            .expect("taffy adds a node"),
        )
    }

    pub fn request_measured(&mut self, style: taffy::Style, measure: Measure) -> LayoutId {
        LayoutId(
            self.tree
                .new_leaf_with_context(style, measure)
                .expect("taffy adds a node"),
        )
    }

    pub fn compute(
        &mut self,
        root: LayoutId,
        available: Size<AvailableSpace>,
        window: &mut Window,
        cx: &mut App,
    ) {
        let space = taffy::Size {
            width: available.width.to_taffy(),
            height: available.height.to_taffy(),
        };
        self.tree
            .compute_layout_with_measure(root.0, space, |inputs, _, measure, style| {
                compute_leaf_layout(
                    inputs,
                    style,
                    |_, _| 0.,
                    |known, avail| {
                        let Some(measure) = measure else {
                            return taffy::Size::ZERO;
                        };
                        let size = measure(
                            Size {
                                width: known.width.map(px),
                                height: known.height.map(px),
                            },
                            Size {
                                width: AvailableSpace::from_taffy(avail.width),
                                height: AvailableSpace::from_taffy(avail.height),
                            },
                            window,
                            cx,
                        );
                        taffy::Size {
                            width: size.width.0,
                            height: size.height.0,
                        }
                    },
                )
            })
            .expect("taffy lays out the tree");
    }

    pub fn bounds(&self, id: LayoutId, offset: Point<Pixels>) -> Bounds<Pixels> {
        let layout = self.tree.layout(id.0).expect("a laid out node");
        let mut origin = Point {
            x: px(layout.location.x),
            y: px(layout.location.y),
        };
        let mut node = id.0;
        while let Some(parent) = self.tree.parent(node) {
            let at = self.tree.layout(parent).expect("a laid out node").location;
            origin.x += px(at.x);
            origin.y += px(at.y);
            node = parent;
        }
        Bounds {
            origin: origin + offset,
            size: Size {
                width: px(layout.size.width),
                height: px(layout.size.height),
            },
        }
    }

    pub fn content_size(&self, id: LayoutId) -> Size<Pixels> {
        let layout = self.tree.layout(id.0).expect("a laid out node");
        Size {
            width: px(layout.scrollable_overflow_rect.right),
            height: px(layout.scrollable_overflow_rect.bottom),
        }
    }
}
