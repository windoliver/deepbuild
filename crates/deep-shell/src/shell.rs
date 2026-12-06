use std::ops::Range;

use crate::bands::{paint_order, topmost_at, Layer};
use crate::layout::{regions, Rect, Regions};

pub const ROW_HEIGHT: f32 = 28.;
pub const LIST_WIDTH: f32 = 300.;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub enum ViewId {
    Root,
    List,
    Row(u64),
    Page,
    Card,
    Input,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Row {
    pub id: u64,
    pub title: String,
    pub state: String,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Counters {
    pub frames: u64,
    pub views_repainted: u64,
    pub whole_window_frames: u64,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Pass {
    pub damage: Rect,
    pub layers: Vec<Layer>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Frame {
    pub passes: Vec<Pass>,
}

impl Frame {
    pub fn views(&self) -> Vec<ViewId> {
        self.passes
            .iter()
            .flat_map(|pass| pass.layers.iter().map(|layer| layer.view))
            .collect()
    }

    pub fn damage(&self) -> Vec<Rect> {
        self.passes.iter().map(|pass| pass.damage).collect()
    }
}

pub struct Shell {
    rows: Vec<Row>,
    regions: Regions,
    scroll: f32,
    hovered: Option<usize>,
    selected: Option<usize>,
    damage: Vec<Rect>,
    counters: Counters,
}

impl Shell {
    pub fn new(rows: Vec<Row>, size: [f32; 2]) -> Shell {
        let regions = regions(size, LIST_WIDTH);
        Shell {
            rows,
            regions,
            scroll: 0.,
            hovered: None,
            selected: None,
            damage: vec![regions.window],
            counters: Counters::default(),
        }
    }

    pub fn rows(&self) -> &[Row] {
        &self.rows
    }

    pub fn regions(&self) -> Regions {
        self.regions
    }

    pub fn hovered(&self) -> Option<usize> {
        self.hovered
    }

    pub fn selected(&self) -> Option<usize> {
        self.selected
    }

    pub fn counters(&self) -> Counters {
        self.counters
    }

    pub fn resize(&mut self, size: [f32; 2]) {
        self.regions = regions(size, LIST_WIDTH);
        self.scroll = self.scroll.min(self.max_scroll());
        self.damage = vec![self.regions.window];
    }

    pub fn row_rect(&self, index: usize) -> Rect {
        let list = self.regions.list;
        Rect::new(
            list.x,
            list.y + index as f32 * ROW_HEIGHT - self.scroll,
            list.w,
            ROW_HEIGHT,
        )
    }

    pub fn visible_rows(&self) -> Range<usize> {
        let first = (self.scroll / ROW_HEIGHT).floor() as usize;
        let last = ((self.scroll + self.regions.list.h) / ROW_HEIGHT).ceil() as usize;
        first.min(self.rows.len())..last.min(self.rows.len())
    }

    pub fn row_at(&self, x: f32, y: f32) -> Option<usize> {
        if !self.regions.list.contains(x, y) {
            return None;
        }
        let index = ((y - self.regions.list.y + self.scroll) / ROW_HEIGHT).floor() as usize;
        (index < self.rows.len()).then_some(index)
    }

    pub fn pointer_moved(&mut self, x: f32, y: f32) {
        let hit = self.row_at(x, y);
        self.hover(hit);
    }

    pub fn pointer_left(&mut self) {
        self.hover(None);
    }

    fn hover(&mut self, hit: Option<usize>) {
        if hit == self.hovered {
            return;
        }
        let before = std::mem::replace(&mut self.hovered, hit);
        for index in [before, hit].into_iter().flatten() {
            self.damage_row(index);
        }
    }

    pub fn click(&mut self, x: f32, y: f32) {
        let Some(hit) = self.row_at(x, y) else {
            return;
        };
        if self.selected == Some(hit) {
            return;
        }
        if let Some(before) = self.selected.replace(hit) {
            self.damage_row(before);
        }
        self.damage_row(hit);
        self.damage.push(self.regions.card);
    }

    pub fn scroll_by(&mut self, dy: f32) {
        let to = (self.scroll + dy).clamp(0., self.max_scroll());
        if to != self.scroll {
            self.scroll = to;
            self.damage.push(self.regions.list);
        }
    }

    fn max_scroll(&self) -> f32 {
        (self.rows.len() as f32 * ROW_HEIGHT - self.regions.list.h).max(0.)
    }

    fn damage_row(&mut self, index: usize) {
        if let Some(rect) = self.row_rect(index).clipped(&self.regions.list) {
            self.damage.push(rect);
        }
    }

    pub fn needs_frame(&self) -> bool {
        !self.damage.is_empty()
    }

    pub fn layers(&self) -> Vec<Layer> {
        let r = self.regions;
        let mut layers = vec![
            Layer::canvas(ViewId::Root, r.window),
            Layer::panel(ViewId::List, r.list),
            Layer::panel(ViewId::Page, r.page),
        ];
        for index in self.visible_rows() {
            if let Some(rect) = self.row_rect(index).clipped(&r.list) {
                layers.push(Layer::panel(ViewId::Row(self.rows[index].id), rect));
            }
        }
        layers.push(Layer::panel(ViewId::Input, r.input));
        layers.push(Layer::card(ViewId::Card, r.card));
        paint_order(&mut layers);
        layers
    }

    pub fn view_at(&self, x: f32, y: f32) -> Option<ViewId> {
        topmost_at(&self.layers(), x, y)
    }

    pub fn take_frame(&mut self) -> Option<Frame> {
        if self.damage.is_empty() {
            return None;
        }
        let layers = self.layers();
        let window = self.regions.window;
        let passes: Vec<Pass> = std::mem::take(&mut self.damage)
            .into_iter()
            .filter_map(|damage| damage.clipped(&window))
            .map(|damage| Pass {
                damage,
                layers: repainted(&layers, &damage),
            })
            .collect();
        self.counters.frames += 1;
        self.counters.views_repainted += passes.iter().map(|p| p.layers.len() as u64).sum::<u64>();
        if passes.iter().any(|p| p.damage.covers(&window)) {
            self.counters.whole_window_frames += 1;
        }
        Some(Frame { passes })
    }
}

fn repainted(layers: &[Layer], damage: &Rect) -> Vec<Layer> {
    let mut painted = Vec::new();
    for layer in layers.iter().rev() {
        if !layer.rect.intersects(damage) {
            continue;
        }
        painted.push(*layer);
        if layer.opaque && layer.rect.covers(damage) {
            break;
        }
    }
    painted.reverse();
    painted
}
