use std::path::{Path, PathBuf};
use std::rc::Rc;

use gpui_kit::test::TestWindowExt as _;
use gpui_kit::{
    div, px, size, AnyWindowHandle, AppContext as _, Bounds, Context, Entity, IntoElement,
    ParentElement as _, Point, Render, Styled as _, TestAppContext, Window, WindowBounds,
    WindowOptions,
};
use gpui_shell::{ScriptView, ShellRuntime};

const FIXTURES: &str = concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../../tests/acceptance/1847-redraft-sweep/fixtures"
);

const PLANTED: [(&str, &str, &str, usize); 3] = [
    (
        "template-import",
        "a dynamic import naming a toolkit module in a template literal",
        "main.js",
        9,
    ),
    (
        "computed-import",
        "a dynamic import whose name is computed",
        "parts/loader.js",
        4,
    ),
    (
        "computed-require",
        "a require that takes a computed name",
        "main.js",
        11,
    ),
];

const PLAIN: &str = "plain";
const PLAIN_WORDS: &str = "plain panel words";

fn blocked(what: &str, why: impl std::fmt::Display) -> ! {
    panic!("BLOCKED: {what}: {why}")
}

fn files_under(folder: &Path, at: &Path, found: &mut Vec<PathBuf>) {
    let entries = std::fs::read_dir(folder.join(at))
        .unwrap_or_else(|error| blocked("a fixture folder can't be read", error));
    for entry in entries {
        let entry = entry.unwrap_or_else(|error| blocked("a fixture folder can't be read", error));
        let path = at.join(entry.file_name());
        if folder.join(&path).is_dir() {
            files_under(folder, &path, found);
        } else {
            found.push(path);
        }
    }
}

fn fixture_files(panel: &str) -> Vec<(PathBuf, Vec<u8>)> {
    let folder = Path::new(FIXTURES).join(panel);
    let mut found = Vec::new();
    files_under(&folder, Path::new(""), &mut found);
    found.sort();
    if found.is_empty() {
        blocked("a fixture panel holds no file", folder.display());
    }
    found
        .into_iter()
        .map(|path| {
            let bytes = std::fs::read(folder.join(&path))
                .unwrap_or_else(|error| blocked("a fixture file can't be read", error));
            (path, bytes)
        })
        .collect()
}

fn planted_copy(panel: &str) -> PathBuf {
    let copy = std::env::temp_dir().join(format!("sweep-1847-{}-{panel}", std::process::id()));
    let _ = std::fs::remove_dir_all(&copy);
    for (path, bytes) in fixture_files(panel) {
        let to = copy.join(path);
        std::fs::create_dir_all(to.parent().expect("a file has a folder"))
            .unwrap_or_else(|error| blocked("the panel's copy can't be written", error));
        std::fs::write(&to, bytes)
            .unwrap_or_else(|error| blocked("the panel's copy can't be written", error));
    }
    copy
}

fn names_place(text: &str, file: &str, line: usize) -> bool {
    let place = format!("{file}:{line}");
    text.match_indices(&place)
        .any(|(at, _)| !text[at + place.len()..].starts_with(|next: char| next.is_ascii_digit()))
}

struct Slot(Option<Entity<ScriptView>>);

impl Render for Slot {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div().size_full().children(self.0.clone())
    }
}

struct Loaded {
    window: AnyWindowHandle,
    view: Entity<ScriptView>,
    _runtime: Rc<ShellRuntime>,
}

fn start_app(cx: &mut TestAppContext) {
    cx.update(|cx| {
        gpui_kit::init(cx);
        deep_app::init(cx);
    });
}

fn load(cx: &mut TestAppContext, dir: &Path) -> Result<Loaded, String> {
    let runtime = deep_app::new_runtime()
        .unwrap_or_else(|error| blocked("the panel runtime didn't start", format!("{error:#}")));
    let mut mounted = Err(String::from("the window never opened"));
    let (window, _) = cx.update(|cx| {
        gpui_kit::open_window(
            WindowOptions {
                window_bounds: Some(WindowBounds::Windowed(Bounds {
                    origin: Point::default(),
                    size: size(px(960.), px(640.)),
                })),
                ..Default::default()
            },
            cx,
            |window, cx| {
                mounted = deep_app::mount_panel(&runtime, dir, window, cx)
                    .map_err(|error| format!("{error:#}"));
                let view = mounted.as_ref().ok().cloned();
                cx.new(|_| Slot(view))
            },
        )
        .unwrap_or_else(|error| blocked("no window opened", format!("{error:?}")))
    });
    mounted.map(|view| Loaded {
        window,
        view,
        _runtime: runtime,
    })
}

fn refusal_failure(
    surface: &str,
    panel: &str,
    what: &str,
    place: (&str, usize),
    verdict: &Result<(), String>,
) -> Option<String> {
    let (file, line) = place;
    match verdict {
        Ok(()) => Some(format!(
            "{surface} doesn't refuse the panel {panel}, which holds {what} at {file}:{line}"
        )),
        Err(why) if !names_place(why, file, line) => Some(format!(
            "{surface} refuses the panel {panel} without naming {file}:{line}, where it holds {what}: {why}"
        )),
        Err(_) => None,
    }
}

#[gpui_kit::test]
fn planted_imports_are_refused_at_pack_check_and_at_load_naming_the_file_and_the_line(
    cx: &mut TestAppContext,
) {
    start_app(cx);
    let mut failures = Vec::new();
    for (panel, what, file, line) in PLANTED {
        let dir = planted_copy(panel);
        let checked = deep_app::panel_module::check(&dir);
        println!("#1847 pack check of {panel}: {checked:?}");
        failures.extend(refusal_failure(
            "the pack check",
            panel,
            what,
            (file, line),
            &checked,
        ));
        let loaded = load(cx, &dir).map(|_| ());
        println!("#1847 load of {panel}: {loaded:?}");
        failures.extend(refusal_failure(
            "the load",
            panel,
            what,
            (file, line),
            &loaded,
        ));
        let _ = std::fs::remove_dir_all(&dir);
    }
    if !failures.is_empty() {
        panic!("FAIL #1847.675d2963: {}", failures.join("; "));
    }
}

#[gpui_kit::test]
fn a_panel_importing_only_the_panel_module_and_its_own_file_by_plain_strings_loads_unchanged(
    cx: &mut TestAppContext,
) {
    start_app(cx);
    let mut failures = Vec::new();
    let dir = planted_copy(PLAIN);
    let checked = deep_app::panel_module::check(&dir);
    println!("#1847 pack check of {PLAIN}: {checked:?}");
    if let Err(why) = &checked {
        failures.push(format!(
            "the pack check refuses the panel {PLAIN}, which imports only \"@deepbuild/panel\" and its own ./words.js, each by one plain string: {why}"
        ));
    }
    match load(cx, &dir) {
        Err(why) => {
            println!("#1847 load of {PLAIN}: Err({why:?})");
            failures.push(format!("the panel {PLAIN} doesn't load: {why}"));
        }
        Ok(loaded) => {
            let view = loaded.view.clone();
            let (build_error, tree) = cx
                .update_window(loaded.window, |_, window, cx| {
                    window.render_frame(cx);
                    let view = view.read(cx);
                    (
                        view.build_error().map(|error| error.to_string()),
                        view.snapshot().map(|snapshot| snapshot.debug_tree()),
                    )
                })
                .unwrap_or_else(|error| blocked("the window didn't draw", format!("{error:?}")));
            println!("#1847 load of {PLAIN}: Ok, build error {build_error:?}, tree {tree:?}");
            if let Some(error) = build_error {
                failures.push(format!(
                    "the panel {PLAIN} loads but doesn't build: {error}"
                ));
            }
            match tree {
                None => failures.push(format!("the panel {PLAIN} loads but draws no tree")),
                Some(tree) if !tree.contains(PLAIN_WORDS) => failures.push(format!(
                    "the panel {PLAIN} loads but doesn't draw {PLAIN_WORDS:?}, the words its own ./words.js gives it: {tree}"
                )),
                Some(_) => {}
            }
        }
    }
    for (path, bytes) in fixture_files(PLAIN) {
        if std::fs::read(dir.join(&path)).ok().as_ref() != Some(&bytes) {
            failures.push(format!(
                "the panel {PLAIN}'s own file {} was changed by the check or the load",
                path.display()
            ));
        }
    }
    let _ = std::fs::remove_dir_all(&dir);
    if !failures.is_empty() {
        panic!("FAIL #1847.fc64718b: {}", failures.join("; "));
    }
}
