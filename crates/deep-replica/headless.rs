//! Issue #338: the replica's checks. Every test here runs the app headless on GPUI's virtual
//! clock, draws over the fixture record, and writes what it saw under `$DEEP_338_OUT` (a temp
//! directory when unset). AppKit needs the main thread for the offscreen Metal renderer, so
//! this target runs without the libtest harness and prints libtest's result lines.

fn main() {
    #[cfg(target_os = "macos")]
    std::process::exit(suite::run());
    // Unrun is not passed: off macOS the suite is INCONCLUSIVE, and says so with a failing exit.
    #[cfg(not(target_os = "macos"))]
    {
        println!("headless: INCONCLUSIVE; the replica renders pixels on macOS only, so none of the #338 checks ran");
        std::process::exit(1);
    }
}

#[cfg(target_os = "macos")]
mod suite {
    use std::{
        path::{Path, PathBuf},
        process::Command,
        rc::Rc,
        time::Instant,
    };

    use deep_app::events::Fixture;
    use deep_app::hosted::Hosted;
    use deep_app::views::{Layout, LINE, NEEDS_YOU, SHIPPED_VIEWS, SIDEBAR};
    use deep_replica::{
        fixture_path, kit, panel_dir, repo_root,
        shell::{open_shell, panel_names, rows_of, script_panel, script_tree},
        snapshot::{first_difference, from_observed, Snapshot},
        SCALE, WINDOW,
    };
    use deep_shell::ui::test::TestWindowExt;
    use deep_shell::ui::{
        AnyWindowHandle, HeadlessAppContext, Hsla, Rgba, TestAppContext, TestDispatcher,
    };
    use serde_json::{json, Value};

    const SCRIPT: &str = "shell:deepbuild-panel/";
    const PLANTED: [&str; 4] = ["cap20", "drop-folded", "list-superseded", "hide-newest"];
    /// The time zone the stored live trees were taken in, and every replica here draws in: a row writes when its
    /// default applies in your time zone (#1458), so the parity holds whatever zone the Mac is set to (#1620).
    const LIVE_ZONE: &str = "UTC";

    fn out() -> PathBuf {
        let out = std::env::var_os("DEEP_338_OUT")
            .map(PathBuf::from)
            .unwrap_or_else(|| {
                std::env::temp_dir().join(format!("deep-338-{}", std::process::id()))
            });
        std::fs::create_dir_all(&out).expect("the output directory");
        out
    }

    fn write_json(path: &Path, value: &Value) {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).expect("the output directory");
        }
        std::fs::write(path, serde_json::to_string_pretty(value).expect("JSON"))
            .unwrap_or_else(|error| panic!("{}: {error}", path.display()));
    }

    fn read_json(path: &Path) -> Value {
        std::fs::read_to_string(path)
            .ok()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_else(|| json!({}))
    }

    /// Adds `value` at `keys` inside the JSON file at `path`, keeping what is there.
    fn merge_json(path: &Path, keys: &[&str], value: Value) {
        let mut root = read_json(path);
        let mut slot = &mut root;
        for key in keys {
            if !slot.is_object() {
                *slot = json!({});
            }
            slot = slot
                .as_object_mut()
                .expect("an object")
                .entry(*key)
                .or_insert(json!({}));
        }
        *slot = value;
        write_json(path, &root);
    }

    fn expected_rows() -> Vec<String> {
        deep_replica::load_state().inbox.rows()
    }

    // The replica binary.

    /// Runs the replica for `view` into `out`; answers the ms from spawn to its first drawn frame.
    fn replica(view: &str, out: &Path) -> f64 {
        use std::io::BufRead as _;
        let start = Instant::now();
        let mut child = Command::new(env!("CARGO_BIN_EXE_deep-replica"))
            .args(["--view", view, "--out"])
            .arg(out)
            .env("TZ", LIVE_ZONE)
            .stdout(std::process::Stdio::piped())
            .spawn()
            .expect("deep-replica spawns");
        let mut stdout = std::io::BufReader::new(child.stdout.take().expect("a piped stdout"));
        let mut line = String::new();
        let mut first_frame = None;
        while stdout.read_line(&mut line).expect("stdout reads") > 0 {
            if line.trim_end() == deep_replica::FIRST_FRAME {
                first_frame = Some(start.elapsed().as_secs_f64() * 1000.);
            }
            print!("{line}");
            line.clear();
        }
        let status = child.wait().expect("deep-replica exits");
        assert!(status.success(), "deep-replica {view} exited with {status}");
        first_frame.unwrap_or_else(|| panic!("deep-replica {view} never reported its first frame"))
    }

    fn replica_launch_under_two_seconds() {
        let scratch = std::env::temp_dir().join(format!("deep-338-launch-{}", std::process::id()));
        // One warm-up pays for paging the freshly linked debug binary in; the five measured
        // launches each start a new process.
        replica("needs-you", &scratch);
        let launches: Vec<f64> = (0..5)
            .map(|_| (replica("needs-you", &scratch) * 10.).round() / 10.)
            .collect();
        let _ = std::fs::remove_dir_all(&scratch);
        write_json(&out().join("launch-ms.json"), &json!(launches));
        for ms in &launches {
            assert!(*ms < 2000., "a launch took {ms} ms: {launches:?}");
        }
    }

    fn png_size(path: &Path) -> (u32, u32) {
        let bytes =
            std::fs::read(path).unwrap_or_else(|error| panic!("{}: {error}", path.display()));
        assert!(
            bytes.starts_with(b"\x89PNG\r\n\x1a\n"),
            "{} is not a PNG",
            path.display()
        );
        let be = |at: usize| {
            u32::from_be_bytes([bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]])
        };
        (be(16), be(20))
    }

    fn view_snapshot(view: &str) -> Snapshot {
        let out = out();
        replica(view, &out);
        let snapshot = Snapshot::read(&out.join("snapshots").join(format!("{view}.json")))
            .expect("the replica wrote a snapshot");
        assert_eq!(snapshot.size, [WINDOW.0 as u32, WINDOW.1 as u32]);
        assert_eq!(snapshot.scale, SCALE as u32);
        let device = [(WINDOW.0 * SCALE) as i64, (WINDOW.1 * SCALE) as i64];
        for node in snapshot.flatten() {
            let [x, y, w, h] = node.bounds;
            assert!(
                x >= 0 && y >= 0 && w >= 0 && h >= 0 && x + w <= device[0] && y + h <= device[1],
                "{view}: {} {:?} lies outside the window: {:?}",
                node.role,
                node.name,
                node.bounds
            );
        }
        assert!(
            snapshot.flatten().iter().any(|node| node.role == "label"),
            "{view}: the tree has no labelled node"
        );
        let (width, height) = png_size(&out.join("screens").join(format!("{view}.png")));
        assert_eq!(
            (width, height),
            (device[0] as u32, device[1] as u32),
            "{view}: screenshot size"
        );
        snapshot
    }

    fn needs_you_view_snapshot() {
        let snapshot = view_snapshot("needs-you");
        // Issue #1172: a row reads as its question, and nothing in the window reads a handle.
        let events = Fixture::load(&fixture_path())
            .expect("the fixture record parses")
            .events();
        let questions: Vec<&str> = expected_rows()
            .iter()
            .map(|handle| {
                events
                    .iter()
                    .find(|e| format!("ask:{}", e["id"].as_str().unwrap_or_default()) == *handle)
                    .and_then(|e| e["data"]["question"].as_str())
                    .unwrap_or_else(|| panic!("the fixture has no question for {handle}"))
            })
            .collect();
        let nodes = snapshot.flatten();
        // #1461: the list's ask rows, by their ids, as many as the window holds, in the projection's order.
        let rows: Vec<&str> = nodes
            .iter()
            .filter(|node| {
                node.id
                    .as_deref()
                    .is_some_and(|id| id.starts_with("ask:") && id.matches(':').count() == 1)
            })
            .filter_map(|node| node.name.as_deref())
            .collect();
        assert!(!rows.is_empty(), "the list draws ask rows");
        assert_eq!(
            rows,
            questions[..rows.len()],
            "the list's Needs you rows are the projection's, oldest first"
        );
        for node in &nodes {
            let read = format!("{:?} {:?}", node.name, node.value);
            assert!(!read.contains("ask:"), "a node reads a handle: {read}");
        }
    }

    fn sidebar_view_snapshot() {
        let snapshot = view_snapshot("sidebar");
        // #1461: the list is one node named Tasks, and every row in it, an ask's or a session's, is a button.
        let nodes = snapshot.flatten();
        let list = nodes
            .iter()
            .find(|node| node.id.as_deref() == Some("list"))
            .expect("the window has its list");
        assert_eq!(list.name.as_deref(), Some("Tasks"));
        let rows: Vec<_> = nodes
            .iter()
            .filter(|node| {
                node.id.as_deref().is_some_and(|id| {
                    (id.starts_with("ask:") || id.starts_with("session:"))
                        && id.matches(':').count() == 1
                })
            })
            .collect();
        assert!(!rows.is_empty(), "the list draws rows");
        assert!(
            rows.iter().all(|row| row.role == "button"),
            "every row is a button (#1454: a replica draws the app's tree)"
        );
    }

    fn session_view_snapshot() {
        let snapshot = view_snapshot("session");
        // Issue #1172: the page is titled as its sidebar row is: by its task, or by the short name a session
        // without one has. Never by its whole id.
        let nodes = snapshot.flatten();
        let by_id = nodes
            .iter()
            .filter_map(|node| node.name.as_deref())
            .find(|name| name.strip_prefix("Session ").is_some_and(|id| id.len() > 8));
        assert_eq!(by_id, None, "the session's page is titled by its id");
        assert!(
            snapshot
                .items
                .iter()
                .any(|(id, value)| id == "session-line" && value.is_array()),
            "the session page's canvas drew its line: {:?}",
            snapshot.items
        );
        // Issue #390: the line's caption and its readout are the canvas's text, shaped by the
        // one shaper and drawn from its atlas; each item says what it showed and its box.
        let item = |id: &str| {
            snapshot
                .items
                .iter()
                .find(|(item, _)| item == id)
                .map(|(_, value)| value.clone())
                .unwrap_or_else(|| panic!("no {id} item in {:?}", snapshot.items))
        };
        let caption = item("session-caption");
        // Issue #1455: the caption names what the readout counts.
        assert_eq!(caption["text"], "Asks with a deadline", "{caption}");
        assert!(caption["sprites"].as_u64().unwrap() > 0, "{caption}");
        let readout = item("session-readout");
        // The page counts the first session's open asks, as its line does.
        let state = deep_replica::load_state();
        let session = state.sessions.first().cloned().unwrap_or_default();
        let points = state
            .inbox
            .open
            .iter()
            .filter(|ask| ask.session == session)
            .count();
        assert_eq!(readout["text"], points.to_string(), "{readout}");
        assert_eq!(readout["bound"], true, "{readout}");
        assert_eq!(readout["widest"], "9999", "{readout}");
        // The box holds the widest value, so the readout keeps its place as the count changes.
        let widest = deep_app::text::measure(&deep_app::text::Label {
            bound: true,
            ..deep_app::text::Label::new("9999")
        })
        .width;
        assert!(
            readout["box"][0].as_f64().unwrap() >= f64::from(f32::from(widest)),
            "the readout's box holds 9999 ({widest:?}): {readout}"
        );
        assert_eq!(readout["ellipsized"], false, "{readout}");
        assert!(readout["sprites"].as_u64().unwrap() > 0, "{readout}");
    }

    fn session_canvas_text_grows_with_the_app_scale() {
        let out = out();
        let caption = || {
            let snapshot = Snapshot::read(&out.join("snapshots/session.json")).expect("a snapshot");
            let (_, value) = snapshot
                .items
                .iter()
                .find(|(id, _)| id == "session-caption")
                .expect("the session page draws its caption");
            value["box"][0].as_f64().expect("a box")
        };
        replica("session", &out);
        let actual = caption();
        let home = out.join("home-at-150");
        std::fs::create_dir_all(home.join(".deepbuild/app")).expect("a home");
        std::fs::write(
            home.join(".deepbuild/app/scale.json"),
            json!({ "scale": 150 }).to_string(),
        )
        .expect("a kept scale");
        let was = std::env::var_os("HOME").expect("a home");
        std::env::set_var("HOME", &home);
        replica("session", &out);
        std::env::set_var("HOME", was);
        let grown = caption();
        let shaped_at = |size: f32| {
            f64::from(f32::from(
                deep_app::text::measure(&deep_app::text::Label {
                    size,
                    ..deep_app::text::Label::new("Asks with a deadline")
                })
                .width,
            ))
        };
        assert_eq!([actual, grown], [shaped_at(13.), shaped_at(13. * 1.5)]);
    }

    /// The readout's pixels: the item says what was asked to be drawn and where; the pixels say
    /// it was painted, inside that box, in the look's session readout role, which nothing else
    /// in the shell is drawn in. That the paint went through the atlas is deep-text-gpui's proof
    /// (tests/acceptance/390), not this one's.
    fn session_readout_in_pixels() {
        let mut opened = open_with(&[], &Layout::shipped("session"));
        let items = deep_app::canvas::items();
        let (_, readout) = items
            .iter()
            .find(|(id, _)| id == "session-readout")
            .unwrap_or_else(|| panic!("no session-readout item in {items:?}"));
        let corner = |value: &Value, index: usize| value[index].as_f64().unwrap() * SCALE as f64;
        let (x0, y0) = (corner(&readout["at"], 0), corner(&readout["at"], 1));
        let (x1, y1) = (
            x0 + corner(&readout["box"], 0),
            y0 + corner(&readout["box"], 1),
        );
        let image = opened
            .cx
            .capture_screenshot(opened.handle)
            .map(deep_replica::picture)
            .expect("offscreen rendering is available");
        let [rr, rg, rb] = bytes(deep_app::chrome::chrome(false).session_readout);
        let tinted = |inside: bool| {
            image
                .enumerate_pixels()
                .filter(|(x, y, pixel)| {
                    let [r, g, b, _] = pixel.0;
                    let (x, y) = (f64::from(*x), f64::from(*y));
                    (x >= x0 && x < x1 && y >= y0 && y < y1) == inside
                        && r.abs_diff(rr) < 40
                        && g.abs_diff(rg) < 40
                        && b.abs_diff(rb) < 40
                })
                .count()
        };
        assert!(
            tinted(true) > 30,
            "the session page painted its readout in its role inside its box {readout}: {} pixels",
            tinted(true)
        );
        assert_eq!(
            tinted(false),
            0,
            "the readout's role outside its box {readout}"
        );
    }

    /// A chrome role's color as sRGB bytes.
    fn bytes(color: Hsla) -> [u8; 3] {
        let c = Rgba::from(color);
        [c.r, c.g, c.b].map(|v| (v * 255.).round() as u8)
    }

    // Script panels in the shell.

    struct Opened {
        cx: HeadlessAppContext,
        handle: AnyWindowHandle,
        shell: deep_shell::ui::Entity<deep_app::views::Shell>,
        /// The runtime and the mounted panels outlive the window, as in the app.
        _runtime: Rc<deep_app::Runtime>,
        _mounted: Vec<deep_shell::ui::Entity<Hosted>>,
    }

    /// Opens the shell on `layout` with the script panels under `panels` registered first.
    fn open_with(panels: &[&str], layout: &Layout) -> Opened {
        let mut cx = deep_replica::headless_context();
        let runtime = deep_app::new_runtime().expect("the panel runtime");
        let dirs: Vec<PathBuf> = panels.iter().map(|panel| panel_dir(panel)).collect();
        let mut mounted = Vec::new();
        let (handle, shell) = cx.update(|cx| {
            open_shell(layout, cx, |window, cx| {
                for dir in &dirs {
                    mounted.push(
                        deep_app::mount_panel(&runtime, dir, window, cx).unwrap_or_else(|error| {
                            panic!("{} failed to load: {error:#}", dir.display())
                        }),
                    );
                }
            })
        });
        cx.update_window(handle, |_, window, cx| {
            window.render_frame(cx);
            deep_app::canvas::clear_items();
            window.render_frame(cx);
        })
        .unwrap();
        Opened {
            cx,
            handle,
            shell,
            _runtime: runtime,
            _mounted: mounted,
        }
    }

    fn list_names(opened: &mut Opened) -> Vec<&'static str> {
        let shell = opened.shell.clone();
        opened
            .cx
            .update(|cx| panel_names(shell.read(cx).regions.read(cx), cx).0)
    }

    fn page_names(opened: &mut Opened) -> Vec<&'static str> {
        let shell = opened.shell.clone();
        opened
            .cx
            .update(|cx| panel_names(shell.read(cx).regions.read(cx), cx).1)
    }

    fn tree_of(opened: &mut Opened, name: &str) -> deep_app::panel_tree::Node {
        let shell = opened.shell.clone();
        opened
            .cx
            .update_window(opened.handle, |_, window, cx| {
                window.render_frame(cx);
                let panel = script_panel(shell.read(cx).regions.read(cx), name, cx)
                    .unwrap_or_else(|| panic!("{name} is not a script panel in the shell"));
                script_tree(panel.read(cx).view().read(cx))
            })
            .unwrap()
    }

    fn script(slot: &str) -> String {
        format!("{SCRIPT}{slot}")
    }

    fn needs_you_layout() -> Layout {
        Layout {
            sidebar: SIDEBAR.into(),
            center: vec![script("needs-you")],
            active: 0,
            line: LINE.into(),
            needs_you: NEEDS_YOU.into(),
        }
    }

    /// The rows a Needs you panel from `dir` draws in the shell's center.
    fn panel_rows(dir: &str) -> Vec<String> {
        let mut opened = open_with(&[dir], &needs_you_layout());
        rows_of(&tree_of(&mut opened, &script("needs-you")))
    }

    fn fixture_panel_rows_match_projection() {
        let rows = panel_rows("338-needs-you");
        write_json(&out().join("needs-you/rows.json"), &json!(rows));
        assert_eq!(rows, expected_rows());
    }

    fn fixture_panel_passes_needs_you_kit() {
        let expected = expected_rows();
        let out = out();
        let fixture = kit::needs_you(&panel_rows("338-needs-you"), &expected);
        let mut planted = serde_json::Map::new();
        for id in PLANTED {
            let rows = panel_rows(&format!("338-{id}"));
            write_json(
                &out.join(format!("needs-you/planted/{id}.rows.json")),
                &json!(rows),
            );
            planted.insert(id.into(), kit::needs_you(&rows, &expected).to_json());
        }
        write_json(
            &out.join("needs-you/kit.json"),
            &json!({ "fixture": fixture.to_json(), "planted": planted }),
        );
        assert!(
            fixture.pass,
            "the fixture panel failed the kit: {fixture:?}"
        );
    }

    fn planted_fails(id: &str, names: &str) {
        let verdict = kit::needs_you(&panel_rows(&format!("338-{id}")), &expected_rows());
        assert!(!verdict.pass, "{id}: the kit passed a planted fault");
        assert_eq!(
            verdict.names.as_deref(),
            Some(names),
            "{id}: the kit named the wrong ask"
        );
    }

    fn planted_cap20_fails_kit() {
        let expected = expected_rows();
        planted_fails("cap20", &expected[20]);
    }

    fn planted_drop_folded_fails_kit() {
        let state = deep_replica::load_state();
        let first_folded = state
            .inbox
            .rows()
            .into_iter()
            .find(|row| state.inbox.folded.contains(row))
            .expect("a folded ask");
        planted_fails("drop-folded", &first_folded);
    }

    fn planted_list_superseded_fails_kit() {
        let state = deep_replica::load_state();
        planted_fails("list-superseded", &state.inbox.superseded[0]);
    }

    fn planted_hide_newest_fails_kit() {
        let expected = expected_rows();
        planted_fails("hide-newest", expected.last().expect("a row"));
    }

    // Parity with the live tree.

    /// A fresh replica snapshot of `view`: the replica runs every time, so a check never reads a
    /// snapshot an earlier build left behind.
    fn replica_snapshot(view: &str) -> Snapshot {
        replica(view, &out());
        Snapshot::read(&out().join("snapshots").join(format!("{view}.json")))
            .expect("the replica's snapshot")
    }

    fn replica_equals_live_tree() {
        let out = out();
        let mut failures = Vec::new();
        for view in SHIPPED_VIEWS {
            let live_path = repo_root().join(format!("docs/spikes/338/out/live/{view}.json"));
            let live = Snapshot::read(&live_path).unwrap_or_else(|error| {
                panic!("the live tree for {view} is missing; run `TZ={LIVE_ZONE} deep-live --view {view} --out {}` on the reference Mac: {error}", live_path.display())
            });
            let replica = replica_snapshot(view);
            let verdict = match first_difference(&replica, &live) {
                None => json!({ "result": "pass" }),
                Some((index, why)) => {
                    failures.push(format!("{view}: {why}"));
                    json!({ "result": "fail", "firstNode": { "index": index }, "why": why })
                }
            };
            merge_json(&out.join("parity.json"), &[view], verdict);
        }
        assert!(
            failures.is_empty(),
            "the replica differs from the live tree:\n{}",
            failures.join("\n")
        );
    }

    fn scale1_snapshot(view: &str) -> Snapshot {
        let mut cx = TestAppContext::build(TestDispatcher::new(0), None);
        cx.update(|cx| {
            deep_app::init(cx);
        });
        let layout = Layout::shipped(view);
        let (handle, _) = cx.update(|cx| open_shell(&layout, cx, |_, _| {}));
        cx.simulate_window_scale_factor_change(handle, 1.0);
        cx.update_window(handle, |_, window, cx| {
            window.render_frame(cx);
            deep_app::canvas::clear_items();
            window.render_frame(cx);
            from_observed(window)
        })
        .unwrap()
    }

    fn scale1_replica_differs_at_first_node() {
        let out = out();
        for view in SHIPPED_VIEWS {
            let scale1 = scale1_snapshot(view);
            assert_eq!(scale1.scale, 1, "{view}: the window is at scale 1");
            write_json(
                &out.join("snapshots").join(format!("{view}.scale1.json")),
                &scale1.to_json(),
            );
            let replica = replica_snapshot(view);
            let (index, why) = first_difference(&replica, &scale1)
                .unwrap_or_else(|| panic!("{view}: the scale-1 tree equals the 2x tree"));
            merge_json(
                &out.join("parity.json"),
                &["scale1", view],
                json!({ "result": "fail", "firstNode": { "index": index }, "why": why }),
            );
            assert_eq!(
                index, 0,
                "{view}: the first node differs, as the window's bounds do"
            );
        }
    }

    // The registry against the app's slots.

    fn slot_sidebar_from_registry() {
        let layout = Layout {
            sidebar: script("sidebar"),
            ..Layout::shipped("needs-you")
        };
        let mut opened = open_with(&["338-sidebar"], &layout);
        assert_eq!(list_names(&mut opened), [script("sidebar")]);
        // #1454, #1461: the pages are the app's, home first.
        assert_eq!(page_names(&mut opened)[0], deep_app::views::HOME);
        let tree = deep_app::panel_tree::texts(&tree_of(&mut opened, &script("sidebar")));
        assert!(tree.iter().any(|text| text == "script sidebar"), "{tree:?}");
    }

    fn slot_home_from_registry() {
        let layout = Layout {
            center: vec![script("home")],
            ..Layout::shipped("home")
        };
        let mut opened = open_with(&["338-home"], &layout);
        assert_eq!(page_names(&mut opened), [script("home")]);
        let tree = deep_app::panel_tree::texts(&tree_of(&mut opened, &script("home")));
        assert!(tree.iter().any(|text| text == "script home"), "{tree:?}");
    }

    fn slot_tab_from_registry() {
        let layout = Layout {
            center: vec![NEEDS_YOU.into(), script("tab")],
            active: 1,
            ..Layout::shipped("needs-you")
        };
        let mut opened = open_with(&["338-tab"], &layout);
        assert_eq!(
            page_names(&mut opened),
            [NEEDS_YOU.to_owned(), script("tab")]
        );
        let tree = deep_app::panel_tree::texts(&tree_of(&mut opened, &script("tab")));
        assert!(tree.iter().any(|text| text == "script tab"), "{tree:?}");
    }

    fn slot_line_from_registry() {
        // #1461: the line is on a session's page; nothing is docked below the window's two regions.
        let layout = Layout {
            line: script("line"),
            ..Layout::shipped("needs-you")
        };
        let mut opened = open_with(&["338-line"], &layout);
        assert!(!page_names(&mut opened).contains(&script("line").as_str()));
        assert!(!list_names(&mut opened).contains(&script("line").as_str()));
    }

    fn slot_replace_needs_you_from_registry() {
        let mut opened = open_with(&["338-needs-you"], &needs_you_layout());
        assert_eq!(page_names(&mut opened), [script("needs-you")]);
        assert_eq!(list_names(&mut opened), [SIDEBAR]);
        let rows = rows_of(&tree_of(&mut opened, &script("needs-you")));
        assert_eq!(
            rows,
            expected_rows(),
            "the replacement draws the projection's rows"
        );
    }

    // The canvas.

    fn canvas_component_in_registry() {
        let layout = Layout {
            center: vec![script("canvas")],
            ..Layout::shipped("home")
        };
        let mut opened = open_with(&["338-canvas"], &layout);
        tree_of(&mut opened, &script("canvas"));
        let items = deep_app::canvas::items();
        assert!(
            items
                .iter()
                .any(|(id, value)| id == "script-line" && *value == json!([3., 1., 4., 1., 5.])),
            "the script's canvas drew its line: {items:?}"
        );
        // The item says what was asked to be drawn; the pixels say it was. The line is the
        // look's line role, the canvas's default, which nothing else in the shell is drawn in.
        let image = opened
            .cx
            .capture_screenshot(opened.handle)
            .map(deep_replica::picture)
            .expect("offscreen rendering is available");
        let [lr, lg, lb] = bytes(deep_app::chrome::chrome(false).session_line);
        let line = image
            .pixels()
            .filter(|pixel| {
                let [r, g, b, _] = pixel.0;
                r.abs_diff(lr) < 40 && g.abs_diff(lg) < 40 && b.abs_diff(lb) < 40
            })
            .count();
        assert!(
            line > 200,
            "the script's canvas painted its line: {line} pixels in the line role"
        );
    }

    pub fn run() -> i32 {
        deep_app::views::set_state(deep_replica::load_state());
        let cases: [(&str, fn()); 19] = [
            (
                "replica_launch_under_two_seconds",
                replica_launch_under_two_seconds,
            ),
            ("needs_you_view_snapshot", needs_you_view_snapshot),
            ("sidebar_view_snapshot", sidebar_view_snapshot),
            ("session_view_snapshot", session_view_snapshot),
            (
                "session_canvas_text_grows_with_the_app_scale",
                session_canvas_text_grows_with_the_app_scale,
            ),
            ("session_readout_in_pixels", session_readout_in_pixels),
            (
                "fixture_panel_rows_match_projection",
                fixture_panel_rows_match_projection,
            ),
            (
                "fixture_panel_passes_needs_you_kit",
                fixture_panel_passes_needs_you_kit,
            ),
            ("planted_cap20_fails_kit", planted_cap20_fails_kit),
            (
                "planted_drop_folded_fails_kit",
                planted_drop_folded_fails_kit,
            ),
            (
                "planted_list_superseded_fails_kit",
                planted_list_superseded_fails_kit,
            ),
            (
                "planted_hide_newest_fails_kit",
                planted_hide_newest_fails_kit,
            ),
            ("replica_equals_live_tree", replica_equals_live_tree),
            (
                "scale1_replica_differs_at_first_node",
                scale1_replica_differs_at_first_node,
            ),
            ("slot_sidebar_from_registry", slot_sidebar_from_registry),
            ("slot_home_from_registry", slot_home_from_registry),
            ("slot_tab_from_registry", slot_tab_from_registry),
            ("slot_line_from_registry", slot_line_from_registry),
            (
                "slot_replace_needs_you_from_registry",
                slot_replace_needs_you_from_registry,
            ),
        ];
        let canvas: (&str, fn()) = ("canvas_component_in_registry", canvas_component_in_registry);
        // As libtest does, a positional argument narrows the run to the tests it names a part of.
        let filter = std::env::args().nth(1).filter(|arg| !arg.starts_with('-'));
        let cases: Vec<(&str, fn())> = cases
            .iter()
            .copied()
            .chain(std::iter::once(canvas))
            .filter(|(name, _)| filter.as_deref().is_none_or(|filter| name.contains(filter)))
            .collect();
        let total = cases.len();
        if total == 0 {
            // A filter that names nothing ran nothing, and nothing unrun passes.
            println!(
                "\ntest result: INCONCLUSIVE. the filter {:?} names no test; nothing ran",
                filter.unwrap_or_default()
            );
            return 1;
        }
        println!("\nrunning {total} tests");
        let mut failed = 0;
        for (name, case) in cases {
            let ok = std::panic::catch_unwind(case).is_ok();
            println!("test {name} ... {}", if ok { "ok" } else { "FAILED" });
            failed += usize::from(!ok);
        }
        println!(
            "\ntest result: {}. {} passed; {failed} failed",
            if failed == 0 { "ok" } else { "FAILED" },
            total - failed
        );
        i32::from(failed > 0)
    }
}
