use std::collections::HashSet;

use deep_shell::actions;
use deep_shell::ui::glyph_tiles::{take_glyph_tiles, tile_at, watch_glyph_tiles};
use deep_shell::ui::label::Role as FontRole;
use deep_shell::ui::prelude::*;
use deep_shell::ui::snapshots::snapshots;
use deep_shell::ui::{
    bounds, div, list, point, px, rgb, size, App, Context, Dispatcher, ElementId, EntityId,
    ListAlignment, ListState, Menu, MenuItem, Modifiers, OwnedMenuItem, Paint, PlatformInput, Role,
    ScrollDelta, ScrollEvent, TouchPhase, Window, WindowBounds, WindowHandle, WindowId,
    WindowOptions,
};
use deep_shell::ui::{note_paints, take_painted};

fn open<V: Render>(
    cx: &mut App,
    w: f32,
    h: f32,
    build: impl FnOnce(&mut App) -> deep_shell::ui::Entity<V>,
) -> WindowHandle<V> {
    let options = WindowOptions {
        window_bounds: Some(WindowBounds::Windowed(bounds(
            point(px(0.), px(0.)),
            size(px(w), px(h)),
        ))),
        ..WindowOptions::default()
    };
    cx.open_window(options, |_, cx| build(cx))
        .expect("a window")
}

struct Panel;

impl Render for Panel {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div().id("panel").size_full().child(
            div()
                .id("row")
                .role(Role::CheckBox)
                .aria_label("Done")
                .aria_selected(true)
                .w(px(40.))
                .h(px(20.)),
        )
    }
}

#[test]
fn snapshots_give_each_role_element_its_whole_id_path_its_name_and_its_check() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let id = open(cx, 100., 100., |cx| cx.new(|_| Panel)).window_id();
    cx.draw_window(id).expect("a frame");
    let seen = cx
        .update_window(id, |window, _| snapshots(window))
        .expect("the window is open");
    let row = seen
        .iter()
        .find(|e| e.label() == Some("Done"))
        .expect("the row is observed");
    let tail: Vec<ElementId> = row.path().iter().rev().take(2).rev().cloned().collect();
    assert_eq!(tail, vec![ElementId::from("panel"), ElementId::from("row")]);
    assert_eq!(row.role(), Some(Role::CheckBox));
    assert_eq!(row.checked(), Some(true));
    assert_eq!(row.disabled(), Some(false));
    assert!(row.visible());
    assert_eq!(row.bounds().size, size(px(40.), px(20.)));
}

struct Words;

impl Render for Words {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div().size_full().text_size(px(20.)).child("ab cd")
    }
}

#[test]
fn glyph_tiles_spell_the_line_the_scene_drew_from_its_glyph_sprites() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    watch_glyph_tiles(true);
    let id = open(cx, 200., 60., |cx| cx.new(|_| Words)).window_id();
    cx.draw_window(id).expect("a frame");
    let seen = take_glyph_tiles();
    watch_glyph_tiles(false);
    let drawn: Vec<[u32; 3]> = cx
        .update_window(id, |window, _| {
            window
                .scene()
                .iter()
                .filter_map(|p| match p.paint {
                    Paint::Glyph { page, uv, .. } => Some(tile_at(page, uv)),
                    _ => None,
                })
                .collect()
        })
        .expect("the window is open");
    assert_eq!(drawn.len(), 4, "a, b, c and d each drew a sprite");
    let keys: Vec<_> = drawn
        .iter()
        .map(|tile| {
            seen.tiles
                .get(tile)
                .expect("each sprite's tile is known")
                .glyph
        })
        .collect();
    let line = seen
        .lines
        .iter()
        .find(|(line, _)| *line == keys)
        .map(|(_, text)| text.as_str());
    assert_eq!(line, Some("ab cd"));
    assert_eq!(seen.blank.len(), 1, "the space is a blank glyph");
    let tile = &seen.tiles[&drawn[0]];
    assert_eq!(tile.family, FontRole::Body.family());
    assert_eq!(tile.weight, 400.);
    assert_eq!(tile.size, 20.);
    let distinct: HashSet<_> = keys.iter().collect();
    assert_eq!(distinct.len(), 4);
}

struct Tall {
    state: ListState,
}

impl Render for Tall {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        list(self.state.clone(), |n, _, _| {
            let h = if n % 2 == 0 { 20. } else { 40. };
            div()
                .h(px(h))
                .w_full()
                .bg(rgb(0x101010 + n as u32))
                .into_any_element()
        })
        .h_full()
    }
}

fn tops(cx: &mut App, id: WindowId) -> Vec<f32> {
    cx.update_window(id, |window, _| {
        window
            .scene()
            .iter()
            .filter_map(|p| match p.paint {
                Paint::Quad { .. } => Some(p.bounds.origin.y.0),
                _ => None,
            })
            .collect()
    })
    .expect("the window is open")
}

#[test]
fn a_list_lays_rows_of_their_own_heights_and_a_wheel_stops_at_its_measured_end() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let state = ListState::new(10, ListAlignment::Top, px(0.)).measure_all();
    let id = open(cx, 100., 100., |cx| cx.new(|_| Tall { state })).window_id();
    cx.draw_window(id).expect("a frame");
    assert_eq!(tops(cx, id), vec![0., 20., 60., 80.]);
    cx.update_window(id, |window, cx| {
        window.dispatch_event(
            PlatformInput::ScrollWheel(ScrollEvent {
                position: point(px(50.), px(50.)),
                delta: ScrollDelta::Pixels(point(px(0.), px(-1000.))),
                modifiers: Modifiers::none(),
                touch_phase: TouchPhase::Moved,
            }),
            cx,
        )
    })
    .expect("the window is open");
    cx.draw_window(id).expect("the scrolled frame");
    assert_eq!(tops(cx, id), vec![0., 40., 60.]);
}

#[test]
fn a_bottom_aligned_list_opens_at_its_end() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let state = ListState::new(10, ListAlignment::Bottom, px(0.)).measure_all();
    let id = open(cx, 100., 100., |cx| cx.new(|_| Tall { state })).window_id();
    cx.draw_window(id).expect("a frame");
    assert_eq!(tops(cx, id), vec![0., 40., 60.]);
}

actions!(reads, [Open]);

#[test]
fn get_menus_gives_an_owned_copy_of_the_menu_bar_the_app_set() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    assert!(cx.get_menus().is_none());
    cx.set_menus([Menu::new("File").items([
        MenuItem::action("Open", Open).disabled(true),
        MenuItem::separator(),
        MenuItem::submenu(Menu::new("Recent").disabled(true)),
    ])]);
    let menus = cx.get_menus().expect("a menu bar");
    assert_eq!(menus.len(), 1);
    assert_eq!(menus[0].name.as_ref(), "File");
    match &menus[0].items[..] {
        [OwnedMenuItem::Action {
            name,
            action,
            disabled,
            ..
        }, OwnedMenuItem::Separator, OwnedMenuItem::Submenu(recent)] => {
            assert_eq!(name, "Open");
            assert!(*disabled);
            assert!(action.partial_eq(&Open));
            assert_eq!(recent.name.as_ref(), "Recent");
            assert!(recent.disabled);
        }
        _ => panic!("the items in order"),
    }
}

#[test]
fn an_entity_id_made_from_a_number_reads_that_number_back() {
    assert_eq!(EntityId::from(7).as_u64(), 7);
}

struct Faded;

impl Render for Faded {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div()
            .id("outer")
            .size_full()
            .opacity(0.5)
            .child(div().id("inner").w(px(30.)).h(px(10.)).opacity(0.5))
            .child(div().id("gone").w(px(30.)).h(px(10.)).invisible())
    }
}

#[test]
fn painted_notes_each_identified_element_at_the_opacity_it_painted_at() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    note_paints(true);
    let id = open(cx, 100., 100., |cx| cx.new(|_| Faded)).window_id();
    cx.draw_window(id).expect("a frame");
    let painted = take_painted();
    note_paints(false);
    let named = |name: &str| {
        painted
            .iter()
            .find(|p| p.id.last() == Some(&ElementId::from(name.to_owned())))
            .cloned()
    };
    let outer = named("outer").expect("outer painted");
    let inner = named("inner").expect("inner painted");
    assert_eq!(outer.opacity, 0.5);
    assert_eq!(inner.opacity, 0.25);
    assert_eq!(inner.bounds.size, size(px(30.), px(10.)));
    assert!(inner
        .id
        .ids()
        .ends_with(&[ElementId::from("outer"), ElementId::from("inner")]));
    assert!(named("gone").is_none(), "a hidden element paints nothing");
    assert!(take_painted().is_empty());
}

struct Labelled;

impl Render for Labelled {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        deep_shell::ui::canvas(
            |_, _, _| (),
            |bounds, _, window, _| {
                let mut label = deep_shell::ui::label::Label::new("ab cd");
                label.size = 20.;
                label.weight = 500;
                deep_shell::ui::label::paint_label(
                    bounds.origin,
                    &label,
                    rgb(0x000000).into(),
                    window,
                );
            },
        )
        .size_full()
    }
}

#[test]
fn glyph_tiles_spell_a_painted_label_from_its_sprites() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    watch_glyph_tiles(true);
    let id = open(cx, 200., 60., |cx| cx.new(|_| Labelled)).window_id();
    cx.draw_window(id).expect("a frame");
    let seen = take_glyph_tiles();
    watch_glyph_tiles(false);
    let drawn: Vec<[u32; 3]> = cx
        .update_window(id, |window, _| {
            let mut sprites: Vec<_> = window
                .scene()
                .iter()
                .filter_map(|p| match p.paint {
                    Paint::Glyph { page, uv, .. } => Some((p.bounds.origin.x.0, tile_at(page, uv))),
                    _ => None,
                })
                .collect();
            sprites.sort_by(|a, b| a.0.total_cmp(&b.0));
            sprites.into_iter().map(|(_, tile)| tile).collect()
        })
        .expect("the window is open");
    assert_eq!(drawn.len(), 4, "a, b, c and d each drew a sprite");
    let keys: Vec<_> = drawn
        .iter()
        .map(|tile| {
            seen.tiles
                .get(tile)
                .expect("each sprite's tile is known")
                .glyph
        })
        .collect();
    let line = seen
        .lines
        .iter()
        .find(|(line, _)| *line == keys)
        .map(|(_, text)| text.as_str());
    assert_eq!(line, Some("ab cd"));
    let tile = &seen.tiles[&drawn[0]];
    assert_eq!(tile.family, FontRole::Body.family());
    assert_eq!(tile.weight, 500.);
    assert_eq!(tile.size, 20.);
}

const SQUARE: &[u8] = br#"<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>"#;

struct Icon;

impl Render for Icon {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div().size_full().child(
            deep_shell::ui::svg()
                .data(SQUARE)
                .size(px(12.))
                .text_color(rgb(0x000000)),
        )
    }
}

#[test]
fn glyph_tiles_name_each_drawn_svg_by_its_binary_path_and_device_size() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    watch_glyph_tiles(true);
    let id = open(cx, 60., 60., |cx| cx.new(|_| Icon)).window_id();
    cx.update_window(id, |window, _| window.set_scale_factor(2.))
        .expect("the window is open");
    cx.draw_window(id).expect("a frame");
    let seen = take_glyph_tiles();
    watch_glyph_tiles(false);
    let images: Vec<u64> = cx
        .update_window(id, |window, _| {
            window
                .scene()
                .iter()
                .filter_map(|p| match &p.paint {
                    Paint::Image { image, .. } => Some(image.id),
                    _ => None,
                })
                .collect()
        })
        .expect("the window is open");
    assert_eq!(images.len(), 1, "the svg drew one image");
    let mut hasher = std::collections::hash_map::DefaultHasher::new();
    std::hash::Hash::hash(SQUARE, &mut hasher);
    let path = format!("__binary_svg__{}", std::hash::Hasher::finish(&hasher));
    assert_eq!(seen.svgs.get(&images[0]), Some(&(path, [24, 24])));
}

struct Spaced;

impl Render for Spaced {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div().size_full().text_size(px(20.)).child("  ab cd  ")
    }
}

#[test]
fn glyph_tiles_keep_a_lines_leading_and_trailing_spaces_in_its_text() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    watch_glyph_tiles(true);
    let id = open(cx, 300., 60., |cx| cx.new(|_| Spaced)).window_id();
    cx.draw_window(id).expect("a frame");
    let seen = take_glyph_tiles();
    watch_glyph_tiles(false);
    let texts: Vec<&str> = seen.lines.iter().map(|(_, text)| text.as_str()).collect();
    assert_eq!(texts, vec!["  ab cd  "]);
}

struct Hidden;

impl Render for Hidden {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let named = |id: &'static str| {
            div()
                .id(id)
                .role(Role::Label)
                .aria_label(id)
                .w(px(20.))
                .h(px(20.))
                .flex_none()
        };
        div()
            .size_full()
            .flex()
            .flex_col()
            .child(named("shown"))
            .child(named("faded").opacity(0.))
            .child(
                div()
                    .id("clip")
                    .h(px(10.))
                    .overflow_hidden()
                    .flex()
                    .flex_col()
                    .child(div().h(px(10.)).flex_none())
                    .child(named("clipped")),
            )
    }
}

#[test]
fn snapshots_count_an_element_its_clip_cuts_off_or_its_opacity_hides_as_unseen() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let id = open(cx, 100., 100., |cx| cx.new(|_| Hidden)).window_id();
    cx.draw_window(id).expect("a frame");
    let seen = cx
        .update_window(id, |window, _| snapshots(window))
        .expect("the window is open");
    let visible = |name: &str| {
        seen.iter()
            .find(|e| e.label() == Some(name))
            .unwrap_or_else(|| panic!("{name} is observed"))
            .visible()
    };
    assert!(visible("shown"));
    assert!(!visible("faded"), "opacity 0 hides it");
    assert!(!visible("clipped"), "its parent's clip cuts it off");
}

#[test]
fn a_modifier_change_carries_caps_lock_to_the_window() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let id = open(cx, 60., 60., |cx| cx.new(|_| Panel)).window_id();
    let on = cx
        .update_window(id, |window, cx| {
            window.dispatch_event(
                PlatformInput::ModifiersChanged(deep_shell::ui::ModifiersChangedEvent {
                    modifiers: Modifiers::none(),
                    capslock: deep_shell::ui::Capslock { on: true },
                }),
                cx,
            );
            window.capslock()
        })
        .expect("the window is open");
    assert!(on.on);
}
