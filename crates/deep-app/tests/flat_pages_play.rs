#![cfg(target_os = "macos")]

use std::cell::RefCell;
use std::hash::{DefaultHasher, Hash as _, Hasher as _};
use std::path::{Path, PathBuf};
use std::rc::Rc;
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant};

use deep_app::show::{CanvasPanel, Presented};
use deep_canvas_marks::look;
use deep_canvas_marks::scene::Record;
use deep_marks_raster::Renderer;
use deep_shell::ui::{
    div, point, px, size, AnyWindowHandle, AppContext as _, Context, Entity, HeadlessAppContext,
    IntoElement, Modifiers, MouseButton, MouseDownEvent, Paint, ParentElement as _, PlatformInput,
    Render, RenderImage, Styled as _, Window,
};
use serde_json::{json, Map, Value};

const NOTEBOOK: &[u8] = include_bytes!("../../deep-canvas-marks/looks/notebook_pencil.json");
const SECONDS: i64 = 705_600_000;
const SIDES: [f64; 2] = [320.0, 240.0];
static ONE_HUB: Mutex<()> = Mutex::new(());

#[derive(Default)]
struct Hub {
    playhead: Option<i64>,
    zoom: Option<f64>,
    locks: bool,
    wrote: Option<Value>,
    calls: Vec<Value>,
}

impl Hub {
    fn answers(&mut self, call: &Value) -> Value {
        self.calls.push(call.clone());
        if call["call"] == "pointer_lock" && self.locks {
            let pressed = self.calls.iter().rev().find(|call| call["call"] == "input");
            return json!({"held": {"panel": pressed.expect("a press")["panel"]}});
        }
        let zoom = self.zoom.unwrap_or(1.0);
        let user = json!({"pan": [0, 0, 0], "azimuth": 0, "elevation": 0, "zoom": zoom});
        let view = json!({"playhead": self.playhead});
        let mut reply = json!({"state": {"camera": {"user": user}, "view": view}});
        if call["event"]["type"] == "behind" {
            reply["presented"] = json!(self.wrote.take());
        }
        reply
    }

    fn sent(&self, kind: &str) -> Vec<&Value> {
        let sent = |call: &&Value| call["event"]["type"] == kind;
        self.calls.iter().filter(sent).collect()
    }
}

struct Room {
    panel: Entity<CanvasPanel>,
    holds_it: bool,
}

impl Render for Room {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let panel = self.holds_it.then(|| self.panel.clone());
        div().size_full().children(panel)
    }
}

struct Stage {
    cx: HeadlessAppContext,
    window: AnyWindowHandle,
    room: Entity<Room>,
    panel: Entity<CanvasPanel>,
    hub: Arc<Mutex<Hub>>,
    evidence: PathBuf,
    _alone: MutexGuard<'static, ()>,
}

fn page(items: Vec<Value>) -> Value {
    let named = items.into_iter().enumerate().map(|(k, mut item)| {
        let id = item["id"].as_str().expect("an ID").to_string();
        item["name"] = json!(id);
        item["layer"] = json!("main");
        item["order"] = json!(format!("a{k:02}"));
        (id, item)
    });
    let items: Map<String, Value> = named.collect();
    json!({"format": 1, "profile": "board", "title": "A page", "description": "A page.",
        "size": SIDES, "requires": {"modules": {"marks2d": "^1", "motion": "^1"}},
        "transport": {"span": "10s", "frame_rate": [60, 1]}, "layers": layers(), "items": items})
}

fn layers() -> Value {
    json!({"main": {"writer": "agent-a", "title": "Main", "order": "a0"}})
}

fn sliding(mut page: Value, id: &str) -> Value {
    let keys = json!({"a": {"t": "0s", "value": 20}, "b": {"t": "2s", "value": 260}});
    let target = format!("items/{id}/at/pos/0");
    page["channels"] = json!({"slide": {"target": target, "type": "f32", "keys": keys}});
    page
}

fn slid(seconds: f64) -> f64 {
    20.0 + 120.0 * seconds.max(0.0)
}

fn group(id: &str, params: Value) -> Value {
    json!({"id": id, "kind": "group@1", "params": params})
}

fn under(parent: &str, mut item: Value) -> Value {
    item["parent"] = json!(parent);
    item
}

fn card(id: &str, x: f64, y: f64) -> Value {
    json!({"id": id, "kind": "rect@1", "at": {"pos": [x, y, 0]},
        "params": {"box": [0, 0, 40, 30], "paint": {"fill": {"role": "ink"}}}})
}

fn dot(id: &str, x: f64) -> Value {
    json!({"id": id, "kind": "circle@1", "at": {"pos": [x, 100, 0]},
        "params": {"center": [0, 0], "r": 8, "paint": {"fill": {"role": "accent"}}}})
}

fn faded(id: &str, x: f64, opacity: f64) -> [Value; 2] {
    let holder = group(id, json!({"opacity": opacity, "isolate": true}));
    [holder, under(id, dot(&format!("{id}-dot"), x))]
}

fn standing(left: f64) -> Value {
    page(vec![card("card", left, 100.0)])
}

fn seen_by(mut page: Value, camera: Value) -> Value {
    page["camera"] = json!("cam");
    page["items"]["cam"] = json!({"id": "cam", "kind": "camera@1", "name": "cam",
        "layer": "main", "order": "a", "params": camera});
    page
}

fn flat(target: [u32; 2], view_width: u32) -> Value {
    let [x, y] = target;
    json!({"projection": "orthographic", "target": [x, y, 0], "view_width": view_width})
}

fn card_sliding_from(left: i64, over: &str) -> Value {
    let keys = json!({
        "a": {"t": "0s", "value": 0, "interp": "linear"},
        "b": {"t": over, "value": 240, "interp": "linear"}});
    json!({"format": 1, "profile": "board", "title": "Card", "description": "A card that slides.",
        "size": SIDES, "requires": {"modules": {"marks2d": "^1", "motion": "^1"}},
        "transport": {"span": "10s", "frame_rate": [60, 1]},
        "channels": {"slide": {"target": "items/card/at/pos/0", "type": "f32", "keys": keys}},
        "layers": layers(),
        "items": {"card": {"id": "card", "kind": "rect@1", "layer": "main", "name": "card", "order": "a1",
            "params": {"box": [left, 100, 40, 40], "paint": {"fill": {"role": "accent"}}}}}})
}

fn on_notebook_paper(mut page: Value) -> Value {
    let kept = json!({"sha256": "0".repeat(64), "license": "Apache-2.0"});
    page["assets"] = json!({"notebook_pencil": kept});
    page["look"] = json!({"asset": "notebook_pencil@1"});
    page
}

fn stroke() -> Value {
    json!({"id": "stroke", "kind": "path@1", "params": {"d": "M 60 60 L 280 80",
        "paint": {"stroke": {"role": "ink", "width": 6}}}})
}

fn stroke_and_card(left: f64) -> Value {
    page(vec![stroke(), card("card", left, 100.0)])
}

fn as_a_still(page: &Value, t: i64, like: &RenderImage) -> Vec<u8> {
    let def = serde_json::from_slice(NOTEBOOK).expect("a look");
    let look = look::resolve_in(&def, &look::bundled(), look::Distance::WhereStatusShows);
    let (doc, record) = (page.as_object().expect("a page"), Record::default());
    let mut renderer = Renderer::new();
    let drawn = renderer.prepare(doc, t, &look.expect("it reads"), &record, Path::new("."));
    let mut drawn = drawn.expect("the still draws");
    drawn.lay_on_page();
    let side = |side: i32| u16::try_from(side).expect("a side in px");
    let (wide, high) = (like.size(0).width.0, like.size(0).height.0);
    let mut pixels = renderer.raster(&drawn, [side(wide), side(high)], None);
    (pixels.as_chunks_mut::<4>().0.iter_mut()).for_each(|p| p.swap(0, 2));
    pixels
}

fn revision((doc, session): (&str, Option<&str>), rev: usize, drawn: &Value) -> Value {
    let [wide, high] = SIDES;
    let owner = json!({"writer": "agent-a"});
    let one = std::slice::from_ref(drawn);
    let drawn = drawn.as_array().map_or(one, Vec::as_slice);
    let layers = drawn.iter().zip(["main", "notes"]).map(|(drawn, name)| {
        let mut layer = json!({"layer": name, "owner": owner, "band": "agent", "doc": doc});
        let drawn = drawn.as_object().expect("what the layer draws").clone();
        layer.as_object_mut().expect("a layer").extend(drawn);
        layer
    });
    json!({"doc": doc, "rev": rev, "session": session, "rect": [0, 0, wide, high],
        "layers": layers.collect::<Vec<Value>>()})
}

impl Stage {
    fn open(name: &str, playhead: Option<i64>, reduces_motion: bool) -> Stage {
        let alone = ONE_HUB.lock().unwrap_or_else(|e| e.into_inner());
        let hub = Arc::new(Mutex::new(Hub {
            playhead,
            ..Hub::default()
        }));
        let asked = hub.clone();
        deep_app::hub::set_local(Some(Arc::new(move |_, params| {
            let mut hub = asked.lock().expect("the hub answers");
            Ok(hub.answers(&params["call"]))
        })));
        let evidence =
            std::env::temp_dir().join(format!("deep-app-flat-{name}-{}", std::process::id()));
        let mut cx = deep_shell::ui::headless_context_with(|| Ok(None));
        cx.update(|cx| cx.set_reduce_motion(reduces_motion));
        let kept = evidence.clone();
        let panel = cx.new(move |_| CanvasPanel::new(kept));
        let holds_it = true;
        let room = cx.new(|_| Room {
            panel: panel.clone(),
            holds_it,
        });
        let root = room.clone();
        let sides = SIDES.map(|side| px(side as f32));
        let window = cx.open_window(size(sides[0], sides[1]), move |_, _| root);
        cx.draw_on_request();
        deep_app::trusted_input::replica_hid(true);
        Stage {
            window: window.expect("a window").into(),
            cx,
            room,
            panel,
            hub,
            evidence,
            _alone: alone,
        }
    }

    fn show(&mut self, doc: &str, page: &Value) {
        let played = self.played(page);
        self.present((doc, Some(doc)), &[played]);
    }

    fn played(&self, page: &Value) -> Value {
        let last = page["track"].as_array().and_then(|track| track.last());
        let from = last.map_or(json!(0), |entry| entry["t"].clone());
        let look = page.get("look").map(|_| self.keep(NOTEBOOK));
        json!({"page": self.keep(page.to_string().as_bytes()), "from": from, "look": look})
    }

    fn inked_all_over(&self, shade: u8) -> Value {
        let [wide, high] = SIDES.map(|side| side as u32);
        let mut png = std::io::Cursor::new(Vec::new());
        image::RgbaImage::from_pixel(wide, high, image::Rgba([shade, 0, 0, 255]))
            .write_to(&mut png, image::ImageFormat::Png)
            .expect("a PNG");
        json!({"picture": self.keep(png.get_ref())})
    }

    fn keep(&self, bytes: &[u8]) -> String {
        let mut hashed = DefaultHasher::new();
        bytes.hash(&mut hashed);
        let sha = format!("{:064x}", hashed.finish());
        let folder = self.evidence.join(&sha[..2]);
        std::fs::create_dir_all(&folder).expect("a folder");
        std::fs::write(folder.join(&sha[2..]), bytes).expect("it is kept");
        sha
    }

    fn present(&mut self, on: (&str, Option<&str>), revisions: &[Value]) {
        let revisions = revisions.iter().enumerate();
        let shown = revisions.map(|(k, drawn)| {
            Presented::from_json(&revision(on, k + 1, drawn)).expect("the revision reads")
        });
        let shown: Vec<_> = shown.collect();
        let panel = self.panel.clone();
        self.cx.update(|cx| {
            panel.update(cx, |panel, cx| {
                shown.into_iter().for_each(|p| panel.present(p, cx));
                cx.notify();
            })
        });
    }

    fn turns_to(&mut self, session: &str) {
        let panel = self.panel.clone();
        self.cx.update(|cx| {
            panel.update(cx, |panel, cx| {
                panel.show_session(session);
                cx.notify();
            })
        });
    }

    fn asked_about(&mut self) -> String {
        self.hub().calls.clear();
        let read = self.until(|stage, _| {
            let hub = stage.hub();
            let read = hub.calls.iter().find(|call| call["call"] == "scope")?;
            Some(read["doc"].as_str().unwrap_or_default().to_owned())
        });
        read.expect("a camera is read")
    }

    fn holds_its_panel(&mut self, holds_it: bool) {
        let room = self.room.clone();
        self.cx.update(|cx| {
            room.update(cx, |room, cx| {
                room.holds_it = holds_it;
                cx.notify();
            })
        });
    }

    fn scrub(&mut self, doc: &str, page: &Value, to: i64) {
        self.hub.lock().expect("the hub").playhead = Some(to);
        self.show(doc, page);
    }

    fn until<T>(&mut self, mut seen: impl FnMut(&mut Stage, bool) -> Option<T>) -> Option<T> {
        let (start, step) = (Instant::now(), Duration::from_millis(5));
        while start.elapsed() < Duration::from_secs(20) {
            // deadline: the panel plays by the clock and draws on a thread of its own; this paces the look at it
            std::thread::sleep(step);
            self.cx.advance_clock(step);
            let asks_again = self.cx.request_frame(self.window);
            let seen = seen(self, asks_again);
            if seen.is_some() {
                return seen;
            }
        }
        None
    }

    fn pages(&mut self) -> Vec<Arc<RenderImage>> {
        let painted = self.cx.update_window(self.window, |_, window, _| {
            let mut pages: Vec<Arc<RenderImage>> = Vec::new();
            for painted in window.scene() {
                if let Paint::Image { image, .. } = &painted.paint {
                    if pages.last().is_none_or(|last| last.id != image.id) {
                        pages.push(image.clone());
                    }
                }
            }
            pages
        });
        painted.expect("the window is open")
    }

    fn rests(&mut self, passes: u32) {
        let mut still = 0;
        let rested = self.until(|_, asks_again| {
            still = if asks_again { 0 } else { still + 1 };
            (still == passes).then_some(())
        });
        rested.expect("the page stops asking for frames");
    }

    fn drawn_at(&mut self, page: &Value, t: i64) -> Arc<RenderImage> {
        self.scrub("a", page, t);
        self.rests(10);
        let pages = self.pages();
        assert_eq!(pages.len(), 1, "one page is drawn");
        pages[0].clone()
    }

    fn cards(&mut self) -> Vec<f64> {
        let mut cards: Vec<f64> = Vec::new();
        for image in self.pages() {
            let wide = image.size(0).width.0 as usize;
            let bgra = image.as_bytes(0).expect("its pixels").as_chunks::<4>().0;
            let inked = bgra.iter().enumerate().filter(|(_, p)| p[3] > 127);
            let left = inked.map(|(i, _)| i % wide).min();
            cards.extend(left.map(|left| left as f64 * SIDES[0] / wide as f64));
        }
        cards
    }

    fn draws(&mut self, cards: &[f64]) {
        let drawn = self.until(|stage, _| (stage.cards() == cards).then_some(()));
        assert!(drawn.is_some(), "the cards are drawn at {:?}", self.cards());
    }

    fn card_comes_to(&mut self, left: f64) -> Vec<f64> {
        let mut seen: Vec<f64> = Vec::new();
        let came = self.until(|stage, _| {
            for card in stage.cards() {
                if seen.last() != Some(&card) {
                    seen.push(card);
                }
            }
            let there = |card: &&f64| (*card - left).abs() <= 1.0;
            seen.last().filter(there).map(|_| ())
        });
        let never = format!("the card's left edge was drawn at {seen:?}, never at {left}");
        came.expect(&never);
        seen
    }

    fn press(&mut self, at: [f64; 2]) -> Value {
        let before = self.hub.lock().expect("the hub").calls.len();
        let [x, y] = at.map(|v| px(v as f32));
        let down = PlatformInput::MouseDown(MouseDownEvent {
            button: MouseButton::Left,
            position: point(x, y),
            modifiers: Modifiers::default(),
            click_count: 1,
            first_mouse: false,
        });
        let sent = self.cx.update_window(self.window, |_, window, cx| {
            window.dispatch_event(down, cx);
        });
        sent.expect("the window is open");
        let hub = self.hub.lock().expect("the hub");
        let down = |call: &&Value| call["event"]["type"] == "down";
        let pressed = hub.calls[before..].iter().find(down);
        pressed.expect("the press reaches the hub").clone()
    }
}

impl Stage {
    fn hub(&self) -> MutexGuard<'_, Hub> {
        self.hub.lock().expect("the hub")
    }

    fn told_behind(&self) -> Vec<String> {
        let hub = self.hub();
        let told = hub.sent("behind").into_iter();
        told.filter_map(|call| Some(call["doc"].as_str()?.to_owned()))
            .collect()
    }

    fn turns(&mut self, event: Value) {
        let panel = self.panel.clone();
        self.cx
            .update(|cx| panel.update(cx, |panel, cx| panel.pad(event, cx)));
    }
}

#[cfg(feature = "canvas-fixture")]
impl Stage {
    fn moves(&mut self, [x, y]: [f64; 2]) {
        let moved = PlatformInput::MouseMove(deep_shell::ui::MouseMoveEvent {
            position: point(px(x as f32), px(y as f32)),
            pressed_button: None,
            modifiers: Modifiers::default(),
        });
        let sent = self.cx.update_window(self.window, |_, window, cx| {
            window.dispatch_event(moved, cx);
        });
        sent.expect("the window is open");
    }

    fn opens_a_page_with_no_canvas(&mut self) {
        deep_app::views::set_canvas(self.panel.clone());
        let page = deep_app::address::Address::page("agents");
        let opened = self.cx.update_window(self.window, |_, window, cx| {
            deep_app::open::open(&page, window, cx)
        });
        opened.expect("the window is open").expect("it opens");
    }
}

impl Drop for Stage {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.evidence);
    }
}

#[test]
fn a_flat_page_stands_where_the_playhead_is_and_follows_it_on_and_back() {
    let page = card_sliding_from(20, "4s");
    let mut stage = Stage::open("scrub", Some(SECONDS), false);
    stage.show("a", &page);
    stage.card_comes_to(80.0);
    stage.scrub("a", &page, 3 * SECONDS);
    stage.card_comes_to(200.0);
    stage.scrub("a", &page, 2 * SECONDS);
    stage.card_comes_to(140.0);
}

#[test]
fn what_moves_on_a_flat_page_is_drawn_where_it_stands_at_five_moments() {
    let keys = json!([{"t": "0s", "show": "one"}, {"t": "0.5s", "show": "two"}]);
    let one = || under("g", card("one", 40.0, 80.0));
    let two = || under("g", dot("two", 220.0));
    let echo = json!({"echo": {"copies": 3, "lag": "0.2s", "decay": 0.5, "newest": "top"}});
    let drift = json!({"rate": [1, 1], "drift": [40, 0], "repeat": [160, 160], "repeat_count": 3});
    let moving = [
        (
            "a card",
            sliding(page(vec![card("card", 20.0, 100.0)]), "card"),
        ),
        (
            "a flip",
            page(vec![
                group("g", json!({"flip": {"keys": keys}})),
                one(),
                two(),
            ]),
        ),
        (
            "an echo",
            sliding(
                page(vec![group("g", echo), under("g", dot("dot", 20.0))]),
                "dot",
            ),
        ),
        (
            "a band",
            page(vec![
                group("band", json!({"parallax": drift})),
                under("band", card("one", 20.0, 20.0)),
            ]),
        ),
    ];
    let still = |what: &str, t: f64| match what {
        "a card" => vec![card("card", slid(t), 100.0)],
        "a flip" => vec![group("g", json!({})), if t < 0.5 { one() } else { two() }],
        "an echo" => [(0.6, 0.125), (0.4, 0.25), (0.2, 0.5), (0.0, 1.0)]
            .iter()
            .enumerate()
            .flat_map(|(k, (late, opacity))| faded(&format!("g{k}"), slid(t - late), *opacity))
            .collect(),
        _ => [[0.0, 0.0], [160.0, 0.0], [0.0, 160.0], [160.0, 160.0]]
            .iter()
            .enumerate()
            .map(|(k, [x, y])| card(&format!("card{k}"), 20.0 + 40.0 * t + x, 20.0 + y))
            .collect(),
    };
    let mut stage = Stage::open("moments", Some(0), false);
    for (what, moving) in &moving {
        let mut seen: Vec<Vec<u8>> = Vec::new();
        for t in [0.0, 0.25, 0.5, 1.0, 1.5] {
            let at = (t * SECONDS as f64) as i64;
            let [drawn, by_hand] = [moving, &page(still(what, t))]
                .map(|page| stage.drawn_at(page, at).as_bytes(0).unwrap().to_vec());
            assert!(drawn == by_hand, "{what} at {t} s is drawn elsewhere");
            if !seen.contains(&drawn) {
                seen.push(drawn);
            }
        }
        let differ = if *what == "a flip" { 2 } else { 5 };
        assert_eq!(seen.len(), differ, "{what} is drawn as it moves");
    }
}

fn rows_inked_at(drawn: &RenderImage, x: f64) -> Vec<f64> {
    let (wide, high) = (drawn.size(0).width.0, drawn.size(0).height.0);
    let k = f64::from(wide) / SIDES[0];
    let column = (x * k) as usize;
    let bgra = drawn.as_bytes(0).expect("its pixels").as_chunks::<4>().0;
    let inked = |y: &usize| bgra[y * wide as usize + column][3] > 127;
    let inked: Vec<usize> = (0..high as usize).filter(inked).collect();
    let from = inked.first().map(|y| *y as f64 / k);
    from.into_iter()
        .chain(inked.last().map(|y| (y + 1) as f64 / k))
        .collect()
}

#[test]
fn a_page_whose_camera_moves_by_itself_fills_its_panel_around_its_middle() {
    let mut stage = Stage::open("roams", Some(0), false);
    for (size, beside, drawn_at) in [
        (
            [320, 120],
            [140.0, -45.0],
            [(40.0, [100.0, 130.0]), (160.0, [15.0, 45.0])],
        ),
        (
            [160, 240],
            [-60.0, 200.0],
            [(120.0, [40.0, 70.0]), (40.0, [200.0, 230.0])],
        ),
    ] {
        let [x, y] = beside;
        let mut roaming = page(vec![card("inside", 20.0, 40.0), card("beside", x, y)]);
        roaming["size"] = json!(size);
        let mut camera = flat(size.map(|side| side / 2), size[0]);
        camera["user"] = json!({"pan": {"edge": {"margin": 4, "rate": 0.5}}});
        let drawn = stage.drawn_at(&seen_by(roaming, camera), 0);
        for (column, rows) in drawn_at {
            assert_eq!(rows_inked_at(&drawn, column), rows, "{size:?} at {column}");
        }
    }
}

#[test]
fn a_page_you_zoom_into_is_drawn_nearer_whatever_its_camera_names() {
    let unnamed = seen_by(standing(140.0), json!({"projection": "orthographic"}));
    let framed = seen_by(standing(140.0), flat([160, 120], 320));
    for (k, page) in [standing(140.0), framed, unnamed].iter().enumerate() {
        let mut stage = Stage::open("zoomed", Some(0), false);
        stage.show("a", page);
        stage.card_comes_to(140.0);
        stage.hub().zoom = Some(2.0);
        stage.press([10.0, 10.0]);
        stage.card_comes_to(120.0);
        let rows = rows_inked_at(&stage.pages()[0], 160.0);
        assert_eq!(rows, [80.0, 140.0], "page {k}");
    }
}

fn filmed() -> Value {
    let mut filmed = seen_by(standing(140.0), flat([160, 120], 320));
    let shot = |from: &str, to: &str, moves: &str, view_width: u32| {
        json!({"start": from, "end": to, "camera": "cam", "move": moves,
            "target": [160, 120, 0], "view_width": view_width})
    };
    filmed["shots"] = json!({"comes": shot("0s", "1.5s", "pan", 320),
        "near": shot("2s", "3s", "hold", 160)});
    filmed
}

#[test]
fn a_page_its_shots_film_moves_with_them_and_rests_after_the_last() {
    let mut stage = Stage::open("filmed", None, false);
    stage.show("a", &filmed());
    let came = stage.card_comes_to(120.0);
    let panned = came.iter().filter(|x| (141.0..219.0).contains(*x)).count();
    assert!(panned > 0, "the pan is skipped: {came:?}");
    assert!(came.contains(&140.0), "the pan ends elsewhere: {came:?}");
    let rows = rows_inked_at(&stage.pages()[0], 160.0);
    assert_eq!(rows, [80.0, 140.0]);
    stage.rests(60);
}

#[test]
fn a_page_its_shots_film_stands_where_the_playhead_is_and_under_reduced_motion_at_the_end() {
    let mut stage = Stage::open("film-scrubbed", Some(0), false);
    for (seconds, left) in [(0, 220.0), (3, 120.0), (1, 152.0), (2, 120.0)] {
        stage.scrub("a", &filmed(), seconds * SECONDS);
        stage.card_comes_to(left);
    }
    drop(stage);
    let mut stage = Stage::open("film-still", None, true);
    stage.show("a", &filmed());
    assert_eq!(stage.card_comes_to(120.0), [120.0]);
    stage.rests(20);
}

#[test]
fn a_trail_on_a_flat_page_lies_between_where_its_dot_was_and_where_it_is() {
    let trail = json!({"id": "trail", "kind": "path@1", "params": {"d": "M 0 0",
        "trail": {"of": "dot", "span": 0.5, "segments": 8, "width": 8, "taper": 0, "fade": 0},
        "paint": {"stroke": {"role": "ink", "width": 3}}}});
    let trailing = sliding(page(vec![trail, dot("dot", 20.0)]), "dot");
    let mut stage = Stage::open("trail", Some(0), false);
    for t in [0.25, 0.5, 0.75, 1.0, 1.5] {
        let drawn = stage.drawn_at(&trailing, (t * SECONDS as f64) as i64);
        let wide = drawn.size(0).width.0 as usize;
        let k = wide as f64 / SIDES[0];
        let row = (100.0 * k) as usize * wide;
        let bgra = drawn.as_bytes(0).unwrap().as_chunks::<4>().0;
        let inked = bgra[row..row + wide].iter().map(|p| p[3] > 127);
        let inked: Vec<usize> = inked
            .enumerate()
            .filter_map(|(x, ink)| ink.then_some(x))
            .collect();
        let (first, last) = (inked[0], inked[inked.len() - 1]);
        assert_eq!(
            inked.len(),
            last - first + 1,
            "the trail reaches its dot at {t} s"
        );
        let ends = [slid(t - 0.5), slid(t) + 8.0].map(|x| x * k);
        let off = [first as f64 - ends[0], last as f64 - ends[1]];
        assert!(
            off.iter().all(|off| off.abs() <= 5.0 * k),
            "{ends:?} at {t} s: {first} to {last}"
        );
    }
}

#[test]
fn a_page_in_a_drawn_look_lies_on_its_ruled_paper_under_its_hand_at_five_moments() {
    let moving = on_notebook_paper(sliding(stroke_and_card(20.0), "card"));
    let mut stage = Stage::open("paper", Some(0), false);
    let mut strokes: Vec<Vec<u8>> = Vec::new();
    for eighths in [0, 1, 2, 7, 12] {
        let t = eighths * SECONDS / 8;
        let drawn = stage.drawn_at(&moving, t);
        let left = slid(eighths as f64 / 8.0);
        let still = as_a_still(&on_notebook_paper(stroke_and_card(left)), t, &drawn);
        let drawn = drawn.as_bytes(0).expect("its pixels");
        assert!(
            drawn == still,
            "at {eighths} eighths of a second it isn't the still"
        );
        assert!(
            drawn.as_chunks::<4>().0.iter().all(|p| p[3] == 255),
            "it has no paper"
        );
        let stroke = drawn[..drawn.len() * 2 / 5].to_vec();
        if !strokes.contains(&stroke) {
            strokes.push(stroke);
        }
    }
    assert_eq!(strokes.len(), 3, "the look's three drawings come in turn");
}

#[test]
fn a_page_that_plays_in_the_dark_theme_lies_on_its_looks_dark_paper() {
    let dark = |page: Value| {
        let mut page = on_notebook_paper(page);
        page["look"]["theme"] = json!("dark");
        page
    };
    let moving = dark(sliding(stroke_and_card(20.0), "card"));
    let drawn = Stage::open("dark", Some(0), false).drawn_at(&moving, 0);
    let still = as_a_still(&dark(stroke_and_card(slid(0.0))), 0, &drawn);
    assert!(drawn.as_bytes(0).expect("its pixels") == still);
}

#[test]
fn a_looks_wobble_goes_on_while_its_page_plays_and_rests_with_it() {
    let mut jumping = on_notebook_paper(stroke_and_card(20.0));
    let key = |t: &str, value: i64| json!({"t": t, "value": value, "interp": "hold"});
    let keys = json!({"a": key("0s", 20), "b": key("2s", 260)});
    let target = "items/card/at/pos/0";
    jumping["channels"] = json!({"jump": {"target": target, "type": "f32", "keys": keys}});
    let ends = |drawing: i64, like: &RenderImage| {
        let page = on_notebook_paper(stroke_and_card(260.0));
        as_a_still(&page, drawing * SECONDS / 8, like)
    };

    let mut stage = Stage::open("wobble", None, false);
    stage.show("a", &jumping);
    let mut waiting: Vec<Vec<u8>> = Vec::new();
    let mut ended: Option<[Vec<u8>; 3]> = None;
    let jumped = stage.until(|stage, _| {
        let drawn = stage.pages().pop()?;
        let pixels = drawn.as_bytes(0).expect("its pixels").to_vec();
        let ended = ended.get_or_insert_with(|| [0, 1, 2].map(|k| ends(k, &drawn)));
        let jumped = ended.contains(&pixels);
        if !jumped && !waiting.contains(&pixels) {
            waiting.push(pixels);
        }
        jumped.then_some(())
    });
    jumped.expect("the card jumps");
    assert!(
        waiting.len() > 1,
        "the strokes stood still for the two seconds before the jump"
    );
    stage.rests(60);
    drop(stage);

    let mut stage = Stage::open("held", None, true);
    stage.show("a", &jumping);
    stage.rests(20);
    let drawn = stage.pages().pop().expect("the page is drawn");
    assert!(
        drawn.as_bytes(0).expect("its pixels") == ends(0, &drawn),
        "under reduced motion it isn't its last moment in the first drawing"
    );
}

#[test]
fn a_flat_page_plays_by_itself_and_draws_no_frame_once_it_has_settled() {
    let mut stage = Stage::open("plays", None, false);
    stage.show("a", &card_sliding_from(20, "1.5s"));
    let seen = stage.card_comes_to(260.0);
    let on_the_way = seen.iter().filter(|x| (21.0..259.0).contains(*x)).count();
    assert!(on_the_way > 0, "the card jumped: {seen:?}");
    stage.rests(60);
}

#[test]
fn a_page_off_the_screen_draws_no_frame_and_goes_on_from_its_own_time_once_it_is_back() {
    let step = |k: i64| {
        let t = format!("{}s", f64::from(k as i32) / 5.0);
        (
            format!("k{k:02}"),
            json!({"t": t, "value": 4 * k, "interp": "hold"}),
        )
    };
    let steps: Map<String, Value> = (0..25).map(step).collect();
    let mut stepping = card_sliding_from(20, "4s");
    stepping["channels"]["slide"]["keys"] = json!(steps);
    let mut stage = Stage::open("away", None, false);
    stage.show("a", &stepping);
    stage.card_comes_to(24.0);
    stage.holds_its_panel(false);
    stage.rests(200);
    stage.holds_its_panel(true);
    let seen = stage.card_comes_to(116.0);
    let missed = [32.0, 36.0, 40.0].iter().filter(|left| seen.contains(left));
    assert_eq!(missed.count(), 0, "it played what nobody saw: {seen:?}");
}

#[test]
fn a_flat_page_rests_where_its_motion_ends_under_reduced_motion() {
    let mut stage = Stage::open("rests", None, true);
    stage.show("a", &card_sliding_from(20, "4s"));
    let seen = stage.card_comes_to(260.0);
    assert_eq!(seen.len(), 1, "the card moved: {seen:?}");
}

#[test]
fn a_flat_page_comes_to_rest_where_its_last_key_and_its_last_clip_leave_it() {
    let keys = |interp: &str| {
        let first = json!({"t": "0s", "value": 60, "interp": interp});
        json!({"a": first, "b": {"t": "1s", "value": 200}})
    };
    let mut keyed = page(vec![card("card", 20.0, 100.0)]);
    keyed["transport"]["span"] = json!("1s");
    let mut clipped = keyed.clone();
    keyed["channels"] = json!({"jumps": {"target": "items/card/at/pos/0", "type": "f32",
        "keys": keys("hold")}});
    let x = json!({"target": "slot:card/at/pos/0", "type": "f32", "keys": keys("linear")});
    clipped["clips"] = json!({"slides": {"slots": {"card": {"type": "rect@1", "required": true}},
        "span": "auto", "channels": {"x": x}}});
    clipped["placements"] =
        json!({"slide": {"clip": "slides", "slots": {"card": "card"}, "start": "0s"}});
    for reduces_motion in [false, true] {
        for (name, page) in [("keyed", &keyed), ("clipped", &clipped)] {
            let mut stage = Stage::open(name, None, reduces_motion);
            stage.show("a", page);
            stage.card_comes_to(200.0);
            stage.rests(20);
            assert_eq!(stage.cards(), [200.0], "{name}");
        }
    }
}

#[test]
fn a_flat_page_never_runs_its_tour_under_reduced_motion() {
    let mut toured = page(vec![card("card", 20.0, 100.0)]);
    toured["requires"]["modules"]["input"] = json!("^1");
    toured["data"] = json!({"moved": 0});
    toured["controls"] = json!({"flip": {"kind": "toggle", "class": "document", "label": "Flip",
        "role": "switch", "default": false, "targets": {"card": "card"}}});
    toured["drivers"] = json!({"goes": {"target": "items/card/at/pos/0", "expr": "20 + v*200",
        "vars": {"v": "controls/flip/value"}}});
    toured["tour"] = json!({"keys": {"flip": [["0.1s", true]]}});
    toured["track"] = json!([{"t": SECONDS / 10, "seq": 1, "control": "flip", "value": true,
        "writer": "tour"}]);
    let mut stage = Stage::open("toured", None, false);
    stage.show("a", &toured);
    stage.card_comes_to(220.0);
    drop(stage);
    let mut stage = Stage::open("untoured", None, true);
    stage.show("a", &toured);
    stage.card_comes_to(20.0);
    stage.rests(20);
    assert_eq!(stage.cards(), [20.0]);
}

#[test]
fn a_press_names_the_page_under_it_and_the_moment_that_page_shows() {
    let mut stage = Stage::open("press", None, false);
    stage.show("a", &card_sliding_from(20, "60s"));
    let under_way = |left: &f64| *left >= 21.0;
    let left = stage.until(|stage, _| stage.cards().first().copied().filter(under_way));
    let left = left.expect("the card moves");
    let call = stage.press([left + 20.0, 120.0]);
    assert_eq!(call["doc"], "a", "{call}");
    let t = call["event"]["t"].as_i64().expect("the frame's time");
    let there = 20.0 + 240.0 * t as f64 / (60 * SECONDS) as f64;
    assert!(
        (left - there).abs() <= 1.0,
        "the card is drawn at {left}, the press says {t}, when it is at {there}"
    );
}

#[test]
fn a_press_lands_on_the_same_place_of_a_page_whose_panel_was_made_smaller() {
    let mut stage = Stage::open("smaller", None, false);
    stage.show("a", &standing(200.0));
    stage.draws(&[200.0]);
    assert_eq!(
        stage.press([220.0, 120.0])["event"]["pos"],
        json!([220.0, 120.0])
    );
    let [wide, high] = SIDES.map(|side| px(side as f32 / 2.0));
    stage.cx.simulate_resize(stage.window, size(wide, high));
    stage.rests(10);
    assert_eq!(
        stage.press([110.0, 60.0])["event"]["pos"],
        json!([220.0, 120.0])
    );
}

#[test]
fn a_press_reaches_the_one_of_two_pages_that_draws_there() {
    let mut stage = Stage::open("two", None, false);
    stage.show("a", &standing(20.0));
    stage.show("b", &standing(200.0));
    stage.draws(&[20.0, 200.0]);
    let pressed = [[40.0, 120.0], [220.0, 120.0], [40.0, 120.0]].map(|at| stage.press(at));
    let docs = pressed.each_ref().map(|call| call["doc"].as_str());
    assert_eq!(docs, [Some("a"), Some("b"), Some("a")]);
}

#[test]
fn a_press_goes_to_the_page_that_draws_there_and_not_by_a_picture_another_no_longer_paints() {
    let mut stage = Stage::open("unpainted", None, false);
    stage.show("a", &standing(20.0));
    let mut over = stage.played(&standing(200.0));
    over["picture"] = stage.inked_all_over(9)["picture"].take();
    stage.present(("b", Some("b")), &[over]);
    stage.draws(&[20.0, 200.0]);
    let pressed = [[40.0, 120.0], [220.0, 120.0]].map(|at| stage.press(at));
    let docs = pressed.each_ref().map(|call| call["doc"].as_str());
    assert_eq!(docs, [Some("a"), Some("b")]);
}

#[test]
fn the_page_you_pressed_in_one_session_isnt_the_one_the_next_session_asks_about() {
    let mut stage = Stage::open("sessions", None, false);
    stage.show("a", &standing(200.0));
    stage.show("b", &standing(200.0));
    let yours = stage.played(&standing(20.0));
    stage.present(("yours", None), &[yours]);
    stage.turns_to("a");
    stage.card_comes_to(20.0);
    assert_eq!(stage.press([40.0, 120.0])["doc"], "yours");
    stage.turns_to("b");
    assert_eq!(stage.asked_about(), "b");
}

#[test]
fn a_sessions_page_is_drawn_without_the_other_pages_on_its_panel() {
    let mut stage = Stage::open("apart", None, false);
    let [mut theirs, own] = [9, 30].map(|shade| stage.inked_all_over(shade));
    theirs["doc"] = json!("a");
    stage.present(("b", Some("b")), &[json!([theirs, own])]);
    stage.turns_to("b");
    stage.rests(3);
    let pages = stage.pages();
    let shade = |page: &Arc<RenderImage>| page.as_bytes(0).expect("its pixels")[2];
    assert_eq!(pages.iter().map(shade).collect::<Vec<u8>>(), [30]);
}

#[test]
fn a_page_shown_anew_starts_where_it_was_last_moved_to() {
    let mut stage = Stage::open("moved", Some(0), false);
    let mut moved = stage.played(&page(vec![card("card", 100.0, 100.0)]));
    let user = json!({"pan": [60, 0, 0], "azimuth": 0, "elevation": 0, "zoom": 1});
    moved["seen"] = json!({"camera": {"user": user}, "view": {"playhead": 0}});
    stage.present(("a", Some("a")), &[moved]);
    assert_eq!(stage.card_comes_to(100.0), [40.0, 100.0]);
}

#[test]
fn a_page_drawn_anew_faster_than_its_pictures_decode_shows_the_first_of_them_and_the_last() {
    let mut stage = Stage::open("pictures", None, false);
    let held = Rc::new(RefCell::new(Vec::new()));
    let (panel, seen) = (stage.panel.clone(), held.clone());
    stage.cx.update(|cx| {
        cx.observe(&panel, move |panel, cx| {
            seen.borrow_mut().push(panel.read(cx).held());
        })
        .detach();
    });
    let drawn = [10, 20, 30].map(|shade| stage.inked_all_over(shade));
    stage.present(("a", Some("a")), &drawn);
    held.borrow_mut().clear();
    let painted = stage.until(|stage, _| stage.pages().pop());
    painted.expect("a picture is painted");
    let shown = held.borrow().iter().position(|held| *held == 1);
    assert_eq!(shown, Some(0), "none is shown before the last: {held:?}");
    stage.rests(3);
    let shade = stage.pages()[0].as_bytes(0).expect("its pixels")[2];
    assert_eq!(shade, 30, "the last one stays");
}

#[test]
fn a_page_at_rest_isnt_covered_by_the_picture_of_another_of_its_layers() {
    let mut stage = Stage::open("layers", None, false);
    let notes = stage.inked_all_over(9);
    for k in 0..40 {
        let doc = format!("doc-{k}");
        let mut left = standing(20.0);
        left["title"] = json!(doc);
        let drawn = json!([stage.played(&left), notes]);
        stage.present((&doc, Some(&doc)), &[drawn]);
        stage.turns_to(&doc);
        stage.card_comes_to(20.0);
        stage.rests(3);
        assert_eq!(stage.cards(), [20.0], "page {k}");
    }
}

#[test]
fn a_press_after_a_page_has_ended_still_plays_what_it_starts() {
    let mut answering = page(vec![card("card", 20.0, 100.0)]);
    answering["requires"]["modules"]["input"] = json!("^1");
    answering["transport"]["span"] = json!("2s");
    answering["data"] = json!({"gone": 0});
    answering["controls"] = json!({"go": {"kind": "toggle", "class": "document", "label": "Go",
        "role": "switch", "default": false, "targets": {"card": "card"}}});
    answering["channels"] = json!({"goes": {"target": "data/gone", "mode": "follow",
        "follow": {"source": "controls/go/value", "model": {"transition": {"span": "0.5s"}}}}});
    answering["drivers"] = json!({"slides": {"target": "items/card/at/pos/0", "expr": "20 + v*200",
        "vars": {"v": "data/gone"}}});
    for reduces_motion in [false, true] {
        let mut stage = Stage::open("ended", None, reduces_motion);
        stage.show("a", &answering);
        stage.card_comes_to(20.0);
        let pressed =
            json!({"t": 30 * SECONDS, "seq": 1, "control": "go", "value": true, "writer": "you"});
        let mut after = answering.clone();
        after["track"] = json!([pressed]);
        stage.show("a", &after);
        stage.card_comes_to(220.0);
        stage.rests(20);
    }
}

#[test]
fn a_page_you_leave_is_told_so_once_at_its_own_time_and_shows_what_it_wrote_then() {
    let mut stage = Stage::open("left", None, false);
    stage.show("a", &standing(20.0));
    stage.show("b", &standing(200.0));
    stage.turns_to("a");
    stage.card_comes_to(20.0);
    let pressed = stage.press([40.0, 120.0])["at"].as_i64();
    let wrote = revision(("a", Some("a")), 2, &stage.played(&standing(140.0)));
    stage.hub().wrote = Some(wrote);
    stage.turns_to("b");
    stage.card_comes_to(200.0);
    assert_eq!(stage.told_behind(), ["a"]);
    let left = stage.hub().sent("behind")[0]["at"].as_i64();
    assert!(left > pressed, "pressed at {pressed:?}, left at {left:?}");
    stage.turns_to("a");
    stage.card_comes_to(140.0);
    stage.rests(3);
    assert_eq!(stage.told_behind(), ["a"], "nobody has touched b");
}

#[test]
fn a_controller_unplugged_is_told_to_a_page_that_plays_nothing_too() {
    let mut stage = Stage::open("unplugged", None, false);
    let still = stage.inked_all_over(30);
    stage.present(("a", Some("a")), &[still]);
    stage.turns_to("a");
    let gone = json!({"type": "pad", "slot": 0, "connected": false});
    let pressed = json!({"type": "pad", "slot": 0, "button": "south", "value": 1});
    for event in [pressed, gone.clone()] {
        stage.turns(event);
    }
    let hub = stage.hub();
    let sent: Vec<&Value> = hub.sent("pad").iter().map(|call| &call["event"]).collect();
    assert_eq!(sent, [&gone]);
}

#[cfg(feature = "canvas-fixture")]
#[test]
fn the_pointer_a_page_has_locked_is_free_once_another_page_shows() {
    deep_app::canvas_fixture::calls_from(Instant::now());
    let leaves: [fn(&mut Stage); 2] = [
        |stage| {
            stage.turns_to("b");
            stage.card_comes_to(200.0);
        },
        Stage::opens_a_page_with_no_canvas,
    ];
    for leaves in leaves {
        let mut stage = Stage::open("locked", None, false);
        stage.hub().locks = true;
        stage.show("a", &standing(20.0));
        stage.show("b", &standing(200.0));
        stage.turns_to("a");
        stage.card_comes_to(20.0);
        stage.press([40.0, 120.0]);
        stage.moves([60.0, 120.0]);
        assert_eq!(stage.hub().sent("motion").len(), 1, "it takes the pointer");
        leaves(&mut stage);
        stage.moves([80.0, 120.0]);
        assert_eq!(stage.hub().sent("motion").len(), 1, "it still has it");
        assert_eq!(stage.told_behind(), ["a"]);
    }
}

impl Stage {
    fn refused(&mut self) -> Vec<Value> {
        let panel = self.panel.clone();
        self.cx.update(|cx| panel.read(cx).refused())
    }

    fn paints_beside_its_pictures(&mut self) -> bool {
        let painted = self.cx.update_window(self.window, |_, window, _| {
            window
                .scene()
                .iter()
                .any(|p| !matches!(p.paint, Paint::Image { .. }))
        });
        painted.expect("the window is open")
    }
}

#[test]
fn a_page_the_app_cannot_draw_keeps_its_picture_and_says_why_it_stays_still() {
    let mut stage = Stage::open("refused", None, false);
    let still = stage.inked_all_over(30);
    stage.present(("a", Some("a")), std::slice::from_ref(&still));
    let held = stage.until(|stage, _| stage.pages().first().map(|image| image.id));
    let held = held.expect("the still is painted");
    assert!(
        !stage.paints_beside_its_pictures(),
        "the still alone is painted"
    );
    let mut needs_logic = standing(20.0);
    needs_logic["requires"]["modules"]["logic"] = json!("^1");
    let mut played = stage.played(&needs_logic);
    played["picture"] = still["picture"].clone();
    stage.present(("a", Some("a")), &[played]);
    let refused = stage.until(|stage, _| Some(stage.refused()).filter(|r| !r.is_empty()));
    let refused = refused.expect("the page the app cannot draw is recorded as refused");
    assert_eq!(refused.len(), 1, "{refused:?}");
    assert_eq!(refused[0]["doc"], "a");
    assert_eq!(refused[0]["layer"], "main");
    assert_eq!(refused[0]["reason"], "module_missing: logic");
    let said = stage.until(|stage, _| stage.paints_beside_its_pictures().then_some(()));
    assert!(
        said.is_some(),
        "why it stays still is painted over the panel"
    );
    let pages = stage.pages();
    assert!(
        pages.iter().any(|image| image.id == held),
        "the still picture stays under it"
    );
}
const ROVER: &str = include_str!("../../deep-show/gallery/input_03_rover.json");
const ROVER_PROGRAM: &[u8] = include_bytes!("../../deep-show/gallery/input_03_rover.wasm");
const ROVER_PROGRAM_SHA: &str = "6a0d54bd5e11b4599213f3ff265c82a8803c9b58983ec501f9556e0ac5d0fd21";
const SPACE_DOWN_AT: i64 = 1_423_195_200;

fn rover_on(stage: &Stage, keyed: bool) -> Value {
    let folder = stage.evidence.join(&ROVER_PROGRAM_SHA[..2]);
    std::fs::create_dir_all(&folder).expect("a folder");
    std::fs::write(folder.join(&ROVER_PROGRAM_SHA[2..]), ROVER_PROGRAM).expect("the program is kept");
    let mut rover: Value = serde_json::from_str(ROVER).expect("the rover reads");
    if keyed {
        rover["track"] = json!([{"t": SPACE_DOWN_AT, "seq": 0, "control": "drive",
            "value": {"action": 0, "repeat": 0}, "writer": "you", "serial": 3}]);
    }
    rover
}

fn ink(image: &RenderImage) -> usize {
    let bgra = image.as_bytes(0).expect("its pixels").as_chunks::<4>().0;
    bgra.iter().filter(|p| p[3] > 127).count()
}

fn page_ink_after_the_still(stage: &mut Stage, still: &Value, rover: &Value) -> Option<usize> {
    stage.present(("rover", Some("rover")), std::slice::from_ref(still));
    let held = stage.until(|stage, _| stage.pages().first().map(|image| image.id));
    let held = held.expect("the still is painted");
    let mut played = stage.played(rover);
    played["picture"] = still["picture"].clone();
    played["keys"] = json!(true);
    let layer = json!({"page": played["page"], "from": played["from"], "look": played["look"]});
    let view = deep_app::scene_view::Played::of(&layer).expect("the layer plays a page");
    let mut alone = deep_app::scene_view::SceneView::new(stage.evidence.clone(), true);
    alone.show(&view);
    std::thread::sleep(Duration::from_secs(2));
    println!("REASON {:?}", alone.reason().map(|why| why.recorded));
    stage.present(("rover", Some("rover")), &[played]);
    let started = Instant::now();
    let mut most = None;
    let mut told = None;
    while started.elapsed() < Duration::from_secs(3) || (most.is_none() && started.elapsed() < Duration::from_secs(20)) {
        stage.until(|_, _| Some(()));
        let painted = stage.pages();
        let page = painted.iter().find(|image| image.id != held);
        let now = (painted.len(), page.is_some());
        if told != Some(now) {
            println!("PAINTED {} images, a page among them {}", now.0, now.1);
            println!("REFUSED {:?}", stage.refused());
            told = Some(now);
        }
        if let Some(page) = page {
            most = most.max(Some(ink(page)));
        }
    }
    println!("REFUSED AT END {:?}", stage.refused());
    most
}

#[test]
fn a_rover_held_as_a_still_plays_its_page_from_the_key_and_inks_the_horn() {
    let mut stage = Stage::open("rover-keyed", None, false);
    let still = stage.inked_all_over(30);
    let rover = rover_on(&stage, true);
    let keyed = page_ink_after_the_still(&mut stage, &still, &rover);
    println!("KEYED INK {keyed:?}");
    drop(stage);
    assert!(keyed.is_some(), "the still stays: no page is painted in its place");
    let mut stage = Stage::open("rover-unkeyed", None, false);
    let still = stage.inked_all_over(30);
    let rover = rover_on(&stage, false);
    let unkeyed = page_ink_after_the_still(&mut stage, &still, &rover);
    println!("UNKEYED INK {unkeyed:?}");
    assert!(unkeyed.is_some(), "the unkeyed rover page is painted too");
    assert!(keyed > unkeyed, "the horn's ring inks the page after the key: {keyed:?} against {unkeyed:?}");
}

fn lamp_figure(keyed: bool) -> Value {
    let mut figure = json!({
        "format": 1, "profile": "figure", "title": "A lamp a key lights", "description": "A figure whose lamp a key lights.",
        "size": [640, 360], "seed": 6519, "camera": "cam", "transport": {"span": "12s", "frame_rate": [60, 1]},
        "requires": {"modules": {"input": "^1", "marks2d": "^1"}},
        "controls": {
            "moves": {"kind": "actions", "class": "document", "label": "Moves", "role": "application",
                "actions": {"jump": {"keys": ["Space"]}}},
            "lamp": {"kind": "press", "class": "document", "label": "Lamp", "role": "button",
                "default": 0, "keys": {"l": 1}},
        },
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "Camera", "order": "a0",
                "params": {"projection": "orthographic", "target": [320, 180, 0], "view_width": 640}},
            "field": {"id": "field", "kind": "rect@1", "name": "Field", "order": "a1",
                "params": {"box": [0, 0, 640, 360], "paint": {"fill": {"role": "muted"}}}, "adjust": {"opacity": 0.3}},
            "glow": {"id": "glow", "kind": "circle@1", "name": "Glow", "order": "a2", "at": {"pos": [320, 180, 0]},
                "params": {"center": [0, 0], "r": 60, "paint": {"fill": {"role": "accent"}}}},
        },
        "drivers": {"lit": {"target": "items/glow/adjust/opacity", "expr": "v", "vars": {"v": "controls/lamp/value"}}},
    });
    if keyed {
        figure["track"] = json!([{"t": SPACE_DOWN_AT, "seq": 0, "control": "lamp", "value": 1,
            "writer": "you", "serial": 3}]);
    }
    figure
}

#[test]
fn a_lamp_held_as_a_still_plays_its_page_from_the_key_and_inks_the_glow() {
    let mut stage = Stage::open("lamp-keyed", None, false);
    let still = stage.inked_all_over(30);
    let keyed = page_ink_after_the_still(&mut stage, &still, &lamp_figure(true));
    println!("KEYED INK {keyed:?}");
    drop(stage);
    assert!(keyed.is_some(), "the still stays: no page is painted in its place");
    let mut stage = Stage::open("lamp-unkeyed", None, false);
    let still = stage.inked_all_over(30);
    let unkeyed = page_ink_after_the_still(&mut stage, &still, &lamp_figure(false));
    println!("UNKEYED INK {unkeyed:?}");
    assert!(unkeyed.is_some(), "the unkeyed lamp page is painted too");
    assert!(keyed > unkeyed, "the glow inks the page after the key: {keyed:?} against {unkeyed:?}");
}
