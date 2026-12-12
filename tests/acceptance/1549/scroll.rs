use std::cell::Cell;
use std::collections::{BTreeMap, HashMap};
use std::fmt;
use std::rc::Rc;

use deep_shell::ui::glyph_tiles::{take_glyph_tiles, tile_at, watch_glyph_tiles};
use deep_shell::ui::prelude::*;
use deep_shell::ui::{
    bounds, div, list, point, px, rgb, size, uniform_list, AnyElement, App, AvailableSpace, Bounds,
    ContentMask, Context, DispatchPhase, Dispatcher, Div, ElementId, GlobalElementId,
    HitboxBehavior, Hsla, InspectorElementId, LayoutId, ListAlignment, ListState, Modifiers,
    Paint, Pixels, PlatformInput, ScrollDelta, ScrollEvent, ScrollWheelEvent, Style, TouchPhase, Window, WindowBounds, WindowId, WindowOptions,
};

const ROWS: usize = 40;
const LINE_HEIGHT: f32 = 17.3;
const TEXT_SIZE: f32 = 13.;
const WIDTH: f32 = 240.;
const HEIGHT: f32 = 160.;
const SCALES: [f32; 3] = [1., 1.25, 2.];
const WHEELS: usize = 500;
const SEED: u32 = 1549;
const SAME_GAP: f32 = 0.01;

#[derive(Clone, Copy, PartialEq)]
enum Offset {
    Raw,
    SnappedStored,
    SnappedForPaint,
}

#[derive(Clone, Copy, PartialEq)]
enum Kind {
    Div,
    UniformList,
    List,
    Column(Offset),
}

impl fmt::Display for Kind {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str(match self {
            Kind::Div => "div",
            Kind::UniformList => "uniform_list",
            Kind::List => "list",
            Kind::Column(Offset::Raw) => "a test column painting its raw stored offset",
            Kind::Column(Offset::SnappedStored) => "a test column snapping its stored offset",
            Kind::Column(Offset::SnappedForPaint) => {
                "a test column snapping only its painted offset"
            }
        })
    }
}

fn background(n: usize) -> Hsla {
    rgb(0xE00000 + n as u32).into()
}

fn ink(n: usize) -> Hsla {
    rgb(0x203000 + n as u32).into()
}

fn row(n: usize) -> Div {
    div()
        .flex_none()
        .w_full()
        .h(px(LINE_HEIGHT))
        .line_height(px(LINE_HEIGHT))
        .text_size(px(TEXT_SIZE))
        .bg(background(n))
        .text_color(ink(n))
        .child(format!("Row {n} of the page"))
}

struct Column {
    rows: Vec<AnyElement>,
    stored: Rc<Cell<f32>>,
    offset: Offset,
}

struct Placed {
    shown: Vec<usize>,
    max: f32,
}

impl Element for Column {
    type RequestLayoutState = ();
    type PrepaintState = Placed;

    fn id(&self) -> Option<ElementId> {
        None
    }

    fn request_layout(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        window: &mut Window,
        cx: &mut App,
    ) -> (LayoutId, ()) {
        (
            window.request_layout(Style::default().size_full(), None, cx),
            (),
        )
    }

    fn prepaint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        bounds: Bounds<Pixels>,
        _: &mut (),
        window: &mut Window,
        cx: &mut App,
    ) -> Placed {
        let scale = window.scale_factor();
        let painted = match self.offset {
            Offset::SnappedForPaint => (self.stored.get() * scale).round() / scale,
            _ => self.stored.get(),
        };
        let mut top = 0.;
        let mut shown = Vec::new();
        window.with_content_mask(Some(ContentMask { bounds }), |window| {
            for (n, row) in self.rows.iter_mut().enumerate() {
                let height = row
                    .layout_as_root(
                        size(
                            AvailableSpace::Definite(bounds.size.width),
                            AvailableSpace::MinContent,
                        ),
                        window,
                        cx,
                    )
                    .height
                    .0;
                let y = top + painted;
                if y + height > 0. && y < bounds.size.height.0 {
                    let origin = bounds.origin + point(px(0.), px(y));
                    window.with_absolute_element_offset(origin, |window| row.prepaint(window, cx));
                    shown.push(n);
                }
                top += height;
            }
        });
        Placed {
            shown,
            max: (top - bounds.size.height.0).max(0.),
        }
    }

    fn paint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        bounds: Bounds<Pixels>,
        _: &mut (),
        placed: &mut Placed,
        window: &mut Window,
        cx: &mut App,
    ) {
        let hitbox = window.insert_hitbox(bounds, HitboxBehavior::Normal);
        window.with_content_mask(Some(ContentMask { bounds }), |window| {
            for n in &placed.shown {
                self.rows[*n].paint(window, cx);
            }
        });
        let (stored, offset, max) = (self.stored.clone(), self.offset, placed.max);
        let view = window.current_view();
        window.on_mouse_event::<ScrollWheelEvent>(move |e, phase, window, cx| {
            if phase != DispatchPhase::Bubble || !hitbox.should_handle_scroll(window) {
                return;
            }
            let scale = window.scale_factor();
            let mut next =
                (stored.get() + e.delta.pixel_delta(window.line_height()).y.0).clamp(-max, 0.);
            if offset == Offset::SnappedStored {
                next = (next * scale).round() / scale;
            }
            if next != stored.get() {
                stored.set(next);
                match view {
                    Some(view) => cx.notify(view),
                    None => window.refresh(),
                }
            }
        });
    }
}

struct Page {
    kind: Kind,
    state: ListState,
    stored: Rc<Cell<f32>>,
}

impl Render for Page {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let rows = match self.kind {
            Kind::Div => div()
                .id("rows")
                .size_full()
                .overflow_y_scroll()
                .flex()
                .flex_col()
                .children((0..ROWS).map(row))
                .into_any_element(),
            Kind::UniformList => uniform_list("rows", ROWS, |range, _, _| {
                range.map(row).collect::<Vec<_>>()
            })
            .size_full()
            .into_any_element(),
            Kind::List => list(self.state.clone(), |n, _, _| row(n).into_any_element())
                .size_full()
                .into_any_element(),
            Kind::Column(offset) => Column {
                rows: (0..ROWS).map(|n| row(n).into_any_element()).collect(),
                stored: self.stored.clone(),
                offset,
            }
            .into_any_element(),
        };
        div().size_full().child(rows)
    }
}

fn open(cx: &mut App, kind: Kind, scale: f32) -> WindowId {
    let options = WindowOptions {
        window_bounds: Some(WindowBounds::Windowed(bounds(
            point(px(0.), px(0.)),
            size(px(WIDTH), px(HEIGHT)),
        ))),
        ..WindowOptions::default()
    };
    let id = cx
        .open_window(options, |_, cx| {
            cx.new(|_| Page {
                kind,
                state: ListState::new(ROWS, ListAlignment::Top, px(0.)).measure_all(),
                stored: Rc::default(),
            })
        })
        .expect("a window")
        .window_id();
    cx.update_window(id, |window, _| window.set_scale_factor(scale))
        .expect("the window is open");
    cx.draw_window(id);
    id
}

fn wheel(cx: &mut App, id: WindowId, dy: f32) {
    cx.update_window(id, |window, cx| {
        window.dispatch_event(
            PlatformInput::ScrollWheel(ScrollEvent {
                position: point(px(WIDTH / 2.), px(HEIGHT / 2.)),
                delta: ScrollDelta::Pixels(point(px(0.), px(dy))),
                modifiers: Modifiers::none(),
                touch_phase: TouchPhase::Moved,
            }),
            cx,
        )
    })
    .expect("the window is open");
    cx.draw_window(id);
}

fn fractional_wheels() -> Vec<f32> {
    let mut seed = SEED;
    (0..WHEELS)
        .map(|_| {
            seed ^= seed << 13;
            seed ^= seed >> 17;
            seed ^= seed << 5;
            -(0.05 + 0.9 * (seed >> 8) as f32 / (1u32 << 24) as f32)
        })
        .collect()
}

fn baseline_minus_top_by_row(
    cx: &mut App,
    id: WindowId,
    tile_tops: &mut HashMap<[u32; 3], f32>,
) -> BTreeMap<usize, f32> {
    tile_tops.extend(
        take_glyph_tiles()
            .tiles
            .into_iter()
            .map(|(tile, seen)| (tile, seen.offset[1])),
    );
    let backgrounds: Vec<Hsla> = (0..ROWS).map(background).collect();
    let inks: Vec<Hsla> = (0..ROWS).map(ink).collect();
    cx.update_window(id, |window, _| {
        let scale = window.scale_factor();
        let mut tops = BTreeMap::new();
        let mut baselines = BTreeMap::new();
        for p in window.scene() {
            let y = p.bounds.origin.y.0 * scale;
            match &p.paint {
                Paint::Quad { background, .. } => {
                    if let Some(n) = backgrounds.iter().position(|c| c == background) {
                        tops.insert(n, y);
                    }
                }
                Paint::Glyph { color, page, uv } => {
                    let n = inks.iter().position(|c| c == color);
                    if let (Some(n), Some(tile_top)) = (n, tile_tops.get(&tile_at(*page, *uv))) {
                        baselines.entry(n).or_insert(y - tile_top);
                    }
                }
                _ => {}
            }
        }
        tops.into_iter()
            .filter_map(|(n, top)| Some((n, baselines.get(&n)? - top)))
            .collect()
    })
    .expect("the window is open")
}

fn gap_holds_at(kind: Kind, scale: f32) -> Result<(), String> {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    watch_glyph_tiles(true);
    let id = open(cx, kind, scale);
    let mut tile_tops = HashMap::new();
    let mut first: BTreeMap<usize, (f32, f32)> = BTreeMap::new();
    let mut offset = 0.;
    let deltas = fractional_wheels();
    let mut found = Ok(());
    for wheels in 0..=WHEELS {
        if wheels > 0 {
            wheel(cx, id, deltas[wheels - 1]);
            offset += deltas[wheels - 1];
        }
        let read = baseline_minus_top_by_row(cx, id, &mut tile_tops);
        if read.is_empty() {
            found = Err(format!(
                "{kind} at scale {scale}: after {wheels} wheels no row painted both its background and a glyph"
            ));
            break;
        }
        if let Some((row, was, at, gap)) = read.into_iter().find_map(|(row, gap)| {
            let (was, at) = *first.entry(row).or_insert((gap, offset));
            ((gap - was).abs() > SAME_GAP).then_some((row, was, at, gap))
        }) {
            found = Err(format!(
                "{kind} at scale {scale}: row {row}'s baseline minus row top read {was:.3} device px at offset {at:.3} px and {gap:.3} device px at offset {offset:.3} px, after {wheels} of {WHEELS} wheels"
            ));
            break;
        }
    }
    watch_glyph_tiles(false);
    found
}

fn gap_holds(kind: Kind) -> Result<(), String> {
    SCALES
        .into_iter()
        .try_for_each(|scale| gap_holds_at(kind, scale))
}

fn top_of_first_row(cx: &mut App, id: WindowId) -> f32 {
    cx.update_window(id, |window, _| {
        window.scene().iter().find_map(|p| match &p.paint {
            Paint::Quad { background: c, .. } if *c == background(0) => Some(p.bounds.origin.y.0),
            _ => None,
        })
    })
    .expect("the window is open")
    .expect("row 0 is painted")
}

fn twenty_slow_wheels_move_two_px(kind: Kind) -> Result<(), String> {
    let scale = 1.;
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let id = open(cx, kind, scale);
    let before = top_of_first_row(cx, id);
    for _ in 0..20 {
        wheel(cx, id, -0.1);
    }
    let moved = before - top_of_first_row(cx, id);
    if (moved - 2.).abs() <= 1. / scale {
        Ok(())
    } else {
        Err(format!(
            "{kind} at scale {scale}: 20 wheels of 0.1 px moved the content {moved:.3} px, not 2 px within one device px"
        ))
    }
}

#[test]
fn a_div_uniform_list_and_list_with_fractional_line_heights_hold_each_rows_baseline_minus_top_at_scales_1_1_25_and_2_over_500_fractional_wheels(
) {
    let failures: Vec<String> = [Kind::Div, Kind::UniformList, Kind::List]
        .into_iter()
        .filter_map(|kind| gap_holds(kind).err())
        .collect();
    assert!(failures.is_empty(), "{}", failures.join("\n"));
}

#[test]
fn a_planted_unsnapped_offset_fails_the_baseline_check_naming_the_row_and_offset() {
    let failure = gap_holds(Kind::Column(Offset::Raw))
        .expect_err("a column painting its raw offset holds every row's baseline minus top");
    println!("{failure}");
    assert!(
        failure.contains(": row ") && failure.contains(" at offset "),
        "the failure names no row and offset: {failure}"
    );
}

#[test]
fn twenty_wheels_of_0_1_px_move_a_div_uniform_list_and_list_2_px_within_one_device_px() {
    let failures: Vec<String> = [Kind::Div, Kind::UniformList, Kind::List]
        .into_iter()
        .filter_map(|kind| twenty_slow_wheels_move_two_px(kind).err())
        .collect();
    assert!(failures.is_empty(), "{}", failures.join("\n"));
}

#[test]
fn a_planted_snap_of_the_stored_offset_moves_0_px_and_fails_the_twenty_wheel_check() {
    let failure = twenty_slow_wheels_move_two_px(Kind::Column(Offset::SnappedStored))
        .expect_err("a column snapping its stored offset moves 2 px");
    println!("{failure}");
    assert!(
        failure.contains("moved the content 0.000 px"),
        "the failure isn't a move of 0: {failure}"
    );
}

#[test]
fn a_column_snapping_only_its_painted_offset_passes_both_checks() {
    let kind = Kind::Column(Offset::SnappedForPaint);
    assert_eq!(gap_holds(kind), Ok(()));
    assert_eq!(twenty_slow_wheels_move_two_px(kind), Ok(()));
}
