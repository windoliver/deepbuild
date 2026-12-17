//! `deep-show live` (#376's proof line, on macOS): the screen-reader smoke run. It plays a
//! scenario's calls, then opens a real, shown window that draws the panel's document as `screen`
//! draws it and exposes the same accessibility tree `see` reads as data, one AccessKit node per
//! part, label, readout and control, at the box the item draws in. A readout is a polite live
//! region whose value is its text, so AccessKit asks VoiceOver to announce it exactly when its
//! value changes. Each frame the panel presented, unchanged ones merged, shows for [`HOLD`] in
//! order, the last for [`LAST`], then the app quits. A screen-reader run is a smoke test, never
//! the check (Rules every primitive follows: Accessible); `see` is the check. One gap from `see`:
//! a readout the view hides leaves the window's tree, so showing it again is announced even when
//! unchanged; the run's scenario must not hide its readout. Controls carry name and role only.
//! It answers one input line, then holds the window and exits.

use std::ffi::{c_char, CStr};
use std::io::Write;
use std::rc::Rc;
use std::sync::Arc;
use std::time::Duration;

use deep_canvas_marks::scene::Record;
use deep_shell::ui::*;
use objc2::runtime::AnyObject;
use objc2::{msg_send, sel};
use raw_window_handle::{HasWindowHandle, RawWindowHandle};
use serde_json::{json, Value};

use crate::hub::Hub;
use crate::window::{bounds, hsla, refused};

/// How long each presented frame shows before the next.
const HOLD: Duration = Duration::from_secs(6);
/// How long the last frame stays, for a person to walk the tree with VoiceOver.
const LAST: Duration = Duration::from_secs(180);
/// #3236: how long each focus announcement the scenario's keys made stays in the polite live
/// region before the next, starting a frame's hold after the window opens.
const SAID: Duration = Duration::from_secs(1);
/// The strip under the panel where the controls sit, in px.
pub(crate) const STRIP: f32 = 40.;

/// One accessibility node and where it sits in the window.
#[derive(Clone)]
pub(crate) struct Node {
    pub(crate) id: String,
    role: accesskit::Role,
    pub(crate) name: String,
    pub(crate) value: Option<String>,
    live: bool,
    pub(crate) bounds: Bounds<Pixels>,
}

/// What one presented frame draws and exposes.
struct Frame {
    picture: Arc<RenderImage>,
    panel: Bounds<Pixels>,
    nodes: Vec<Node>,
}

/// An element that draws nothing and is one node of the accessibility tree, at its bounds.
pub(crate) fn ax_node(node: Node) -> Stateful<Div> {
    let b = node.bounds;
    let element = div()
        .id(ElementId::Name(node.id.clone().into()))
        .role(node.role)
        .accessibility_id(node.id)
        .aria_label(node.name)
        .absolute()
        .left(b.origin.x)
        .top(b.origin.y)
        .w(b.size.width)
        .h(b.size.height);
    let element = match node.value {
        Some(value) => element.aria_value(value),
        None => element,
    };
    if node.live {
        element.aria_live("polite")
    } else {
        element
    }
}

/// An item's role as an assistive client's: a part is a graphic, a label and a readout are text.
fn item_role(role: &str) -> accesskit::Role {
    match role {
        "part" => accesskit::Role::Image,
        "control" => accesskit::Role::Button,
        _ => accesskit::Role::Label,
    }
}

/// A control's ARIA role as AccessKit's; one this build doesn't map stays unknown, named still.
fn control_role(role: &str) -> accesskit::Role {
    match role {
        "slider" => accesskit::Role::Slider,
        "switch" => accesskit::Role::Switch,
        "checkbox" => accesskit::Role::CheckBox,
        "button" => accesskit::Role::Button,
        "listbox" => accesskit::Role::ListBox,
        "combobox" => accesskit::Role::ComboBox,
        "radiogroup" => accesskit::Role::RadioGroup,
        "spinbutton" => accesskit::Role::SpinButton,
        _ => accesskit::Role::Unknown,
    }
}

struct View {
    frames: Rc<Vec<Frame>>,
    k: usize,
    ground: Hsla,
    ink: Hsla,
    /// #3236: the focus announcements the scenario's keys made, in order, and the one the polite
    /// live region holds now.
    said: Rc<Vec<String>>,
    j: Option<usize>,
}

impl Render for View {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let frames = self.frames.clone();
        let k = self.k;
        let ink = self.ink;
        let labels: Vec<(Point<Pixels>, deep_shell::ui::label::Label)> = frames[k]
            .nodes
            .iter()
            .filter(|n| n.bounds.origin.y >= frames[k].panel.bottom())
            .map(|n| {
                let at = n.bounds.origin + point(px(4.), px(10.));
                (at, deep_shell::ui::label::Label::new(n.name.clone()))
            })
            .collect();
        let prepared = labels.clone();
        let painted = canvas(
            move |_, window, _| {
                for (_, label) in &prepared {
                    deep_shell::ui::label::prepare(label, window.scale_factor());
                }
            },
            move |_, _, window, _| {
                let f = &frames[k];
                let _ = window.paint_image(
                    f.panel,
                    f.panel,
                    Corners::default(),
                    f.picture.clone(),
                    0,
                    false,
                );
                for (at, label) in &labels {
                    deep_shell::ui::label::paint_label(*at, label, ink, window);
                }
            },
        )
        .size_full();
        // One polite live region whose value is the focus announcement said now, so AppKit is
        // asked to announce each as the replica's `see` lists it.
        let panel = self.frames[k].panel;
        let saying = self.j.and_then(|j| self.said.get(j)).map(|text| Node {
            id: "announcement".into(),
            role: accesskit::Role::Status,
            name: String::new(),
            value: Some(text.clone()),
            live: true,
            bounds: Bounds::new(panel.origin, size(px(1.), px(1.))),
        });
        let nodes = self.frames[k]
            .nodes
            .iter()
            .chain(saying.as_ref())
            .map(|n| ax_node(n.clone()));
        div()
            .size_full()
            .relative()
            .bg(self.ground)
            .child(painted)
            .children(nodes)
    }
}

/// The nodes of one frame: the tree `see` reads, each item at its drawn box in the panel and
/// the controls side by side in the strip under it, and the items heard but drawn in no box.
pub(crate) fn nodes(
    doc: &Value,
    hidden: &[String],
    boxes: &[(String, [f64; 4])],
    panel: [f64; 4],
    record: &Record,
) -> (Vec<Node>, Vec<String>) {
    let readouts = crate::access::readouts(doc, hidden);
    let mut out = Vec::new();
    let mut unboxed = Vec::new();
    let mut strip_x = panel[0];
    for n in crate::access::tree_with(doc, hidden, record)
        .into_iter()
        .skip(1)
    {
        let id = n["id"].as_str().unwrap_or("").to_string();
        let name = n["name"].as_str().unwrap_or("").to_string();
        let role = n["role"].as_str().unwrap_or("");
        if doc.pointer(&format!("/controls/{id}")).is_some() {
            let width = 16. + 8. * name.chars().count() as f64;
            out.push(Node {
                role: control_role(role),
                value: None,
                live: false,
                bounds: bounds([strip_x, panel[1] + panel[3], width, f64::from(STRIP)]),
                id,
                name,
            });
            strip_x += width + 8.;
            continue;
        }
        let Some((_, b)) = boxes.iter().find(|(b, _)| *b == id) else {
            unboxed.push(id);
            continue;
        };
        // #3236: a mark set's value is what it holds, in words.
        let holds = n["value"].as_str();
        out.push(Node {
            role: item_role(role),
            value: readouts.get(&id).cloned().or(holds.map(str::to_string)),
            live: readouts.contains_key(&id),
            bounds: bounds(*b),
            id,
            name,
        });
    }
    (out, unboxed)
}

/// One step of the run, drawn at once. A draw is what gives AccessKit the tree and has it announce,
/// and the display asks for none of a window nobody can see (covered, minimized, on another Space).
fn step(window: WindowHandle<View>, cx: &mut AsyncApp, to: impl FnOnce(&mut View)) {
    let _ = window.update(cx, |view, _, cx| {
        to(view);
        cx.notify();
    });
    let _ = cx.update_window(window, |_, window, _| window.refresh());
}

/// Plays the scenario's calls, then shows the panel the first document on screen sits in.
pub fn show(hub: &mut Hub<'_>) -> Value {
    let Some((doc, panel_id)) = hub
        .scenario
        .docs
        .iter()
        .next()
        .map(|(d, p)| (d.clone(), p.clone()))
    else {
        return refused("no_document");
    };
    let presented = hub.presented(&panel_id);
    let Some(list) = presented.get("frames").and_then(Value::as_array).cloned() else {
        return presented;
    };
    let panel = hub
        .slot(&panel_id)
        .expect("a document's panel is in the scenario");
    let px_size = crate::snapshot::px([panel[2], panel[3]]);
    let palette = hub.look.light.clone();
    let ground = palette.get("ground").copied().unwrap_or([255; 3]);
    let ink = palette.get("ink").copied().unwrap_or([0; 3]);
    let record = hub.record();
    let mut frames = Vec::new();
    let mut shown = Vec::new();
    // #3236: each landing of a focus the scenario's keys moved, said in the live window as in `see`.
    let said: Rc<Vec<String>> = Rc::new(
        hub.scopes
            .get(&panel_id)
            .map(|s| &s.picks.said)
            .into_iter()
            .flatten()
            .filter_map(|a| a["text"].as_str().map(str::to_string))
            .collect(),
    );
    let mut last: Option<(u64, Vec<String>)> = None;
    let mut title = String::from("deep-show live");
    for frame in list {
        let (Some(rev), Some(vsync)) = (frame["rev"].as_u64(), frame["vsync"].as_i64()) else {
            continue;
        };
        let hidden = crate::access::hidden_of(&frame);
        if last.as_ref() == Some(&(rev, hidden.clone())) {
            continue;
        }
        last = Some((rev, hidden.clone()));
        let Some(revision) = hub.revision(&doc, rev) else {
            return refused("no_revision");
        };
        if let Some(t) = revision["title"].as_str() {
            title = t.to_string();
        }
        let drawable = crate::shared::drawable(&revision);
        let Ok(drawn) = hub.renderer.prepare(
            drawable.as_object().expect("a document is an object"),
            0,
            &hub.look,
            &record,
            &hub.scenario.evidence,
        ) else {
            return refused("not_drawn");
        };
        let scale = drawn.scale(px_size);
        let boxes: Vec<(String, [f64; 4])> = drawn
            .boxes()
            .into_iter()
            .map(|(id, b)| {
                let at = [
                    panel[0] + b[0] * scale,
                    panel[1] + b[1] * scale,
                    b[2] * scale,
                    b[3] * scale,
                ];
                (id, at)
            })
            .collect();
        let rgba = hub.renderer.raster(&drawn, px_size, Some(ground));
        let Some(picture) = crate::window::picture(rgba, px_size) else {
            return refused("no_picture");
        };
        // #3236: with its tables inlined, so a set's value comes from the rows it draws.
        let mut heard = revision.clone();
        let _ = hub.inline_tables(&mut heard);
        let (nodes, unboxed) = nodes(&heard, &hidden, &boxes, panel, &record);
        shown.push(json!({
            "rev": rev,
            "vsync": vsync,
            "nodes": nodes.iter().map(|n| json!({"id": n.id, "name": n.name, "value": n.value})).collect::<Vec<_>>(),
            "unboxed": unboxed,
        }));
        frames.push(Frame {
            picture,
            panel: bounds(panel),
            nodes,
        });
    }
    if frames.is_empty() {
        return refused("not_presented");
    }
    let window_size = size(
        px((panel[0] + panel[2]) as f32),
        px((panel[1] + panel[3]) as f32 + STRIP),
    );
    let frames = Rc::new(frames);
    let (ground, ink) = (hsla(ground), hsla(ink));
    deep_shell::ui::application().run(move |cx| {
        let count = frames.len();
        let opened = cx.open_window(
            WindowOptions {
                window_bounds: Some(WindowBounds::Windowed(Bounds::centered(
                    None,
                    window_size,
                    cx,
                ))),
                titlebar: Some(TitlebarOptions {
                    title: Some(title.into()),
                    ..Default::default()
                }),
                show: true,
                focus: true,
                ..Default::default()
            },
            |_, cx| {
                cx.new(|_| View {
                    frames,
                    k: 0,
                    ground,
                    ink,
                    said: said.clone(),
                    j: None,
                })
            },
        );
        // AppKit's run loop ends the process when the app quits, so the reply goes out here,
        // once the window is open or has failed to.
        let reply = match opened {
            Ok(_) => json!({"ok": true, "shown": shown}),
            Err(_) => refused("no_window"),
        };
        let mut out = std::io::stdout().lock();
        let _ = writeln!(out, "{reply}");
        let _ = out.flush();
        drop(out);
        let Ok(handle) = opened else {
            cx.quit();
            return;
        };
        cx.activate(true);
        let _ = cx.update_window(handle.window_id(), |window, cx| {
            window.on_window_should_close(cx, |_, cx| {
                cx.quit();
                true
            });
            read_tree(window);
            window.refresh();
        });
        let spoken = said.len();
        cx.spawn(async move |cx| {
            cx.background_executor().timer(HOLD).await;
            for j in 0..spoken {
                step(handle, cx, |view| view.j = Some(j));
                cx.background_executor().timer(SAID).await;
            }
        })
        .detach();
        cx.spawn(async move |cx| {
            for k in 1..count {
                cx.background_executor().timer(HOLD).await;
                step(handle, cx, |view| view.k = k);
            }
            cx.background_executor().timer(LAST).await;
            cx.update(|cx| cx.quit());
        })
        .detach();
    });
    std::process::exit(0)
}

pub(crate) fn ns_view(window: &Window) -> Option<*mut AnyObject> {
    let handle = HasWindowHandle::window_handle(window).ok()?;
    let RawWindowHandle::AppKit(handle) = handle.as_raw() else {
        return None;
    };
    Some(handle.ns_view.as_ptr().cast())
}

unsafe fn text_of(obj: *mut AnyObject) -> Option<String> {
    if obj.is_null() {
        return None;
    }
    let text: *mut AnyObject = msg_send![&*obj, description];
    if text.is_null() {
        return None;
    }
    let utf8: *const c_char = msg_send![&*text, UTF8String];
    (!utf8.is_null()).then(|| CStr::from_ptr(utf8).to_string_lossy().into_owned())
}

unsafe fn ax_text(obj: &AnyObject, attribute: objc2::runtime::Sel) -> Option<String> {
    let answers: bool = msg_send![obj, respondsToSelector: attribute];
    if !answers {
        return None;
    }
    let value: *mut AnyObject = msg_send![obj, performSelector: attribute];
    text_of(value)
}

unsafe fn ax_rows(obj: &AnyObject, out: &mut Vec<Value>, depth: u32) {
    if let Some(id) = ax_text(obj, sel!(accessibilityIdentifier)).filter(|i| !i.is_empty()) {
        let mut row = json!({
            "id": id,
            "role": ax_text(obj, sel!(accessibilityRole)).unwrap_or_default(),
            "name": ax_text(obj, sel!(accessibilityLabel))
                .filter(|n| !n.is_empty())
                .or_else(|| ax_text(obj, sel!(accessibilityTitle)))
                .unwrap_or_default(),
        });
        if let Some(sub) = ax_text(obj, sel!(accessibilitySubrole)) {
            row["subrole"] = json!(sub);
        }
        if let Some(value) = ax_text(obj, sel!(accessibilityValue)) {
            row["value"] = json!(value);
        }
        out.push(row);
    }
    if depth > 32 {
        return;
    }
    let answers: bool = msg_send![obj, respondsToSelector: sel!(accessibilityChildren)];
    if !answers {
        return;
    }
    let children: *mut AnyObject = msg_send![obj, accessibilityChildren];
    if children.is_null() {
        return;
    }
    let count: usize = msg_send![&*children, count];
    for i in 0..count {
        let child: *mut AnyObject = msg_send![&*children, objectAtIndex: i];
        if !child.is_null() {
            ax_rows(&*child, out, depth + 1);
        }
    }
}

pub(crate) fn read_tree(window: &Window) -> Vec<Value> {
    let mut rows = Vec::new();
    if let Some(view) = ns_view(window) {
        // SAFETY: the view is alive while the window is, and so is its NSWindow; this runs
        // on the main thread.
        unsafe {
            let ns_window: *mut AnyObject = msg_send![&*view, window];
            if !ns_window.is_null() {
                ax_rows(&*ns_window, &mut rows, 0);
            }
        }
    }
    rows
}

pub(crate) fn live(startup: &'static crate::Startup, line: &str) -> Value {
    let Some((input, scenario)) = crate::read_line(line) else {
        return crate::bad_input();
    };
    match input.get("live") {
        None => {
            let mut hub = Hub::new(&scenario, startup);
            hub.run_calls();
            show(&mut hub)
        }
        Some(options) => match crate::watch::parse(options, crate::call) {
            // fixed: the live run's scenario, from the one line it reads
            Some(options) => crate::watch::run(Box::leak(Box::new(scenario)), startup, options),
            None => crate::bad_input(),
        },
    }
}
