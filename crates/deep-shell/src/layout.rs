use taffy::prelude::*;

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Rect {
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
}

impl Rect {
    pub fn new(x: f32, y: f32, w: f32, h: f32) -> Rect {
        Rect { x, y, w, h }
    }

    pub fn right(&self) -> f32 {
        self.x + self.w
    }

    pub fn bottom(&self) -> f32 {
        self.y + self.h
    }

    pub fn intersects(&self, other: &Rect) -> bool {
        self.x < other.right()
            && other.x < self.right()
            && self.y < other.bottom()
            && other.y < self.bottom()
    }

    pub fn contains(&self, x: f32, y: f32) -> bool {
        x >= self.x && x < self.right() && y >= self.y && y < self.bottom()
    }

    pub fn covers(&self, other: &Rect) -> bool {
        self.x <= other.x
            && self.y <= other.y
            && self.right() >= other.right()
            && self.bottom() >= other.bottom()
    }

    pub fn clipped(&self, to: &Rect) -> Option<Rect> {
        let x = self.x.max(to.x);
        let y = self.y.max(to.y);
        let r = self.right().min(to.right());
        let b = self.bottom().min(to.bottom());
        (r > x && b > y).then(|| Rect::new(x, y, r - x, b - y))
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Regions {
    pub window: Rect,
    pub list: Rect,
    pub page: Rect,
    pub card: Rect,
    pub input: Rect,
}

pub const PAGE_PADDING: f32 = 24.;
pub const LANE_WIDTH: f32 = 680.;
pub const CARD_HEIGHT: f32 = 168.;
pub const INPUT_HEIGHT: f32 = 56.;

pub fn regions(size: [f32; 2], list_width: f32) -> Regions {
    let mut tree: TaffyTree<()> = TaffyTree::new();
    let leaf = |tree: &mut TaffyTree<()>, style: Style| tree.new_leaf(style).expect("a leaf");
    let card = leaf(
        &mut tree,
        Style {
            size: Size {
                width: percent(1.),
                height: length(CARD_HEIGHT),
            },
            flex_shrink: 0.,
            ..Default::default()
        },
    );
    let gap = leaf(
        &mut tree,
        Style {
            flex_grow: 1.,
            ..Default::default()
        },
    );
    let input = leaf(
        &mut tree,
        Style {
            size: Size {
                width: percent(1.),
                height: length(INPUT_HEIGHT),
            },
            flex_shrink: 0.,
            ..Default::default()
        },
    );
    let lane = tree
        .new_with_children(
            Style {
                flex_direction: FlexDirection::Column,
                flex_grow: 1.,
                max_size: Size {
                    width: length(LANE_WIDTH),
                    height: auto(),
                },
                ..Default::default()
            },
            &[card, gap, input],
        )
        .expect("the lane");
    let page = tree
        .new_with_children(
            Style {
                flex_grow: 1.,
                justify_content: Some(JustifyContent::CENTER),
                padding: taffy::Rect {
                    left: length(PAGE_PADDING),
                    right: length(PAGE_PADDING),
                    top: length(PAGE_PADDING),
                    bottom: length(PAGE_PADDING),
                },
                ..Default::default()
            },
            &[lane],
        )
        .expect("the page");
    let list = leaf(
        &mut tree,
        Style {
            size: Size {
                width: length(list_width),
                height: percent(1.),
            },
            flex_shrink: 0.,
            ..Default::default()
        },
    );
    let root = tree
        .new_with_children(
            Style {
                size: Size {
                    width: length(size[0]),
                    height: length(size[1]),
                },
                ..Default::default()
            },
            &[list, page],
        )
        .expect("the window");
    tree.compute_layout(root, Size::MAX_CONTENT)
        .expect("the shell lays out");
    let at = |node, origin: [f32; 2]| {
        let l = tree.layout(node).expect("a laid-out node");
        Rect::new(
            origin[0] + l.location.x,
            origin[1] + l.location.y,
            l.size.width,
            l.size.height,
        )
    };
    let page_rect = at(page, [0., 0.]);
    let lane_rect = at(lane, [page_rect.x, page_rect.y]);
    Regions {
        window: Rect::new(0., 0., size[0], size[1]),
        list: at(list, [0., 0.]),
        page: page_rect,
        card: at(card, [lane_rect.x, lane_rect.y]),
        input: at(input, [lane_rect.x, lane_rect.y]),
    }
}
