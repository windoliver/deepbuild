//! Issue #1454: the views you installed, in the real window. The hub lists every loaded package's views with what
//! `panel@1` said of them. A view that passed mounts in its area, from a copy of its folder, since gpui-shell writes
//! files beside a script it runs and the installed bytes are the ones their digest names. Its pages and commands, and
//! the shipped pages, go to ⌘K. One that didn't ship with the app runs in a panel host, with its pages (#358).

use std::path::{Path, PathBuf};
use std::rc::Rc;
use std::sync::Arc;

use gpui_kit::*;
use gpui_shell::ShellRuntime;
use serde_json::{json, Value};

use crate::address::Address;
use crate::commands::{entries, Entry, Open, Palette, View};
use crate::copy;
use crate::panel_tree::Node;
use crate::views;

/// The pages ⌘K always lists, which View lists too (#1462): Home, Needs you, Agents, Rules and Decided, then each
/// view you installed in the `sidebar` area as a page by its name (#1461); and the preferences it opens the box for.
pub fn shipped_pages() -> Vec<Entry> {
    let shipped = [
        (copy::text("installed.home"), "home"),
        (copy::text("installed.needs_you"), "needs-you"),
        (copy::text("installed.agents"), "agents"),
        (copy::text("installed.rules"), "rules"),
        (copy::text("installed.decided"), "decided"),
    ]
    .map(|(name, page)| (name.to_owned(), Address::page(page)));
    let installed = views::page_names().into_iter().filter_map(|name| {
        Some((
            name.clone(),
            format!("page/{name}").parse::<Address>().ok()?,
        ))
    });
    shipped
        .into_iter()
        .chain(installed)
        .map(|(name, address)| Entry::Open { name, address })
        .chain(crate::words::preference_entries())
        .collect()
}

/// A view's command run from ⌘K, off the main thread: it ends in one notice in the window saying it ran or why it
/// didn't (#1462). The planted opener only logs, as the merge base did.
pub fn run_command(name: &str, action: &str, cx: &mut App) {
    let (name, action) = (name.to_owned(), action.to_owned());
    let ran = cx.background_spawn(async move {
        crate::hub::call_app("command.run", json!({ "action": action }))
    });
    cx.spawn(async move |cx| {
        let said = match ran.await {
            Ok(_) => copy::fill("installed.ran", &[&name]),
            Err(error) => copy::fill("installed.didnt_run", &[&name, &crate::hub::why(&error)]),
        };
        if cfg!(feature = "plant-opener-only-logs") {
            eprintln!("deep-app: {said}");
            return;
        }
        cx.update(|cx| crate::notice::show(said, cx));
    })
    .detach();
}

/// An installed view that didn't load ends as a page that won't open does: one notice in the window naming it (#1462).
/// The planted app writes it to the error stream only, as the merge base did.
pub fn failed(name: &str, why: &str, cx: &mut App) {
    eprintln!("deep-app: {name} didn't load: {why}");
    if !cfg!(feature = "plant-failed-view-silent") {
        crate::notice::show(copy::fill("installed.didnt_load", &[&name, &why]), cx);
    }
}

/// What opening a ⌘K entry does in the app: a command runs off the main thread, a page mounts in the page region.
pub fn opener(runtime: Rc<ShellRuntime>) -> Open {
    Rc::new(move |entry, window, cx| match entry {
        Entry::Command { name, action } => {
            run_command(name, action, cx);
            None
        }
        // ⌘K runs an action of the table and opens an address itself.
        Entry::Open { .. } | Entry::Action { .. } | Entry::Hit(_) => None,
        Entry::Preference { name, .. } => {
            crate::words::open_preference(name, window, cx);
            None
        }
        Entry::Page { panel, .. } => {
            let page = entry.page_props()?;
            #[cfg(feature = "plant-page-drops-param")]
            let page = json!({ "name": page["name"] });
            let fallback = HOSTED.with(|hosted| hosted.borrow().get(panel).cloned());
            let mounted = if let Some(fallback) = fallback {
                let name = entry.name().to_owned();
                let shown: crate::hosted::Shown = Box::new(move |shown, cx| {
                    if let Err(why) = shown {
                        failed(&name, &why, cx);
                    }
                });
                crate::hosted::mount(
                    entry.name(),
                    panel,
                    Some(&page),
                    |_| Ok(()),
                    shown,
                    fallback,
                    cx,
                )
                .map(AnyView::from)
            } else {
                crate::mount_page(&runtime, panel, &page, window, cx)
                    .map(AnyView::from)
                    .map_err(|error| format!("{error:#}"))
            };
            match mounted {
                Ok(view) => Some(view),
                Err(error) => {
                    failed(entry.name(), &error, cx);
                    None
                }
            }
        }
    })
}

/// Copies `from` over `to`.
pub(crate) fn copy_folder(from: &Path, to: &Path) -> std::io::Result<()> {
    if to.exists() {
        std::fs::remove_dir_all(to)?;
    }
    std::fs::create_dir_all(to)?;
    for entry in std::fs::read_dir(from)? {
        let (entry, into) = {
            let entry = entry?;
            let into = to.join(entry.file_name());
            (entry, into)
        };
        if entry.file_type()?.is_dir() {
            copy_folder(&entry.path(), &into)?;
        } else {
            std::fs::copy(entry.path(), into)?;
        }
    }
    Ok(())
}

/// Where the app keeps its copy of a view's panel.
fn copy_of(extension: &str, name: &str) -> PathBuf {
    let folder = format!("{}+{name}", extension.replace('/', "+"));
    crate::hub::root().join("app").join("panels").join(folder)
}

thread_local! {
    static HOSTED: std::cell::RefCell<std::collections::HashMap<PathBuf, crate::hosted::Fallback>> = Default::default();
}

fn copy_view(view: &Value, dir: &Path) -> Result<(), String> {
    let from = view["folder"]
        .as_str()
        .ok_or_else(|| copy::text("installed.no_folder").to_owned())?;
    copy_folder(Path::new(from), dir).map_err(|e| e.to_string())?;
    // The record of the kit revision a view was installed against is the hub's word, never its package's: a view the
    // hub lists with none passed panel@1 before revision 2 (#3233), and still loads.
    let record = json!({ "slot": "panel@1", "revision": view["revision"].as_u64().unwrap_or(1) });
    std::fs::write(dir.join(crate::panel_rules::RECORD), record.to_string())
        .map_err(|e| e.to_string())
}

fn earlier(extension: &str, name: &str, dir: &Path) -> crate::hosted::Fallback {
    let (extension, name, dir) = (extension.to_owned(), name.to_owned(), dir.to_owned());
    Arc::new(move |why| {
        let hub = |method: &str, params: Value| {
            crate::hub::call_app(method, params).map_err(|error| crate::hub::why(&error))
        };
        let back = hub(
            "view.crashed",
            json!({ "id": extension, "view": name, "why": why }),
        )?;
        if back["status"] != "rolled_back" {
            return Err(back["reason"].as_str().unwrap_or_default().to_owned());
        }
        let listed = hub("views.installed", json!({}))?;
        let view = listed["views"]
            .as_array()
            .into_iter()
            .flatten()
            .find(|view| view["extension"] == extension.as_str() && view["name"] == name.as_str())
            .ok_or_else(|| copy::text("installed.no_folder").to_owned())?;
        copy_view(view, &dir)
    })
}

fn first_tree(dir: &Path) -> fn(&Node) -> Result<(), String> {
    fn held(tree: &Node) -> Result<(), String> {
        match crate::panel_rules::findings(tree).into_iter().next() {
            Some(found) => Err(found.text),
            None => Ok(()),
        }
    }
    fn earlier(_: &Node) -> Result<(), String> {
        Ok(())
    }
    if crate::panel_rules::held_to(dir) >= crate::panel_rules::REVISION {
        held
    } else {
        earlier
    }
}

/// One listed view: whether `panel@1` passed, the planted app taking every one.
fn may_mount(view: &Value) -> bool {
    cfg!(feature = "plant-panel-skips-kit") || view["kit"] == "PASS"
}

/// Mounts the views the hub lists and gives ⌘K their entries. A view that fails its kit, or doesn't mount, stays out,
/// and the app's log names why.
pub fn load(
    palette: &Entity<Palette>,
    runtime: &Rc<ShellRuntime>,
    window: &mut Window,
    cx: &mut App,
) {
    let listed = crate::record::call("views.installed", json!({}));
    let listed = listed
        .as_ref()
        .and_then(|reply| reply["views"].as_array())
        .cloned()
        .unwrap_or_default();
    let views_in_commands: Rc<std::cell::RefCell<Vec<View>>> = Rc::default();
    let republish: Rc<dyn Fn(&mut App)> = {
        let (palette, views_in_commands) = (palette.clone(), views_in_commands.clone());
        Rc::new(move |cx| {
            let mut listed = shipped_pages();
            listed.extend(entries(&views_in_commands.borrow()));
            palette.update(cx, |palette, cx| palette.set_entries(listed, cx));
        })
    };
    for view in &listed {
        let name = view["name"].as_str().unwrap_or_default();
        if !may_mount(view) {
            failed(
                name,
                &copy::fill("installed.kit_reads", &[&view["kit"]]),
                cx,
            );
            continue;
        }
        let dir = copy_of(view["extension"].as_str().unwrap_or_default(), name);
        let area = view["area"].as_str().unwrap_or("tab").to_owned();
        let extension = view["extension"].as_str().unwrap_or_default();
        let mounted = copy_view(view, &dir).and_then(|()| {
            // What the kit's current revision would refuse in a view held to an earlier one, as its listing has it.
            if let Some(reading) = view["reading"].as_str() {
                eprintln!("deep-app: {name}: {reading}");
            }
            if view["origin"] == "shipped" {
                return crate::mount_panel(runtime, &dir, window, cx)
                    .map(|view| Some(AnyView::from(view)))
                    .map_err(|e| format!("{e:#}"));
            }
            let fallback = earlier(extension, name, &dir);
            HOSTED.with(|hosted| hosted.borrow_mut().insert(dir.clone(), fallback.clone()));
            let handle = window.window_handle();
            let (named, panel, area) = (name.to_owned(), dir.clone(), area.clone());
            let (views_in_commands, republish) = (views_in_commands.clone(), republish.clone());
            let shown: crate::hosted::Shown = Box::new(move |shown, cx| {
                match shown {
                    Ok(view) => {
                        let _ = handle.update(cx, |_, window, cx| {
                            views::place(&area, &named, view.into(), window, cx);
                            window.refresh();
                        });
                    }
                    Err(why) => {
                        failed(&named, &why, cx);
                        views_in_commands
                            .borrow_mut()
                            .retain(|view| view.panel != panel);
                    }
                }
                republish(cx);
            });
            crate::hosted::mount(name, &dir, None, first_tree(&dir), shown, fallback, cx)
                .map(|_| None)
        });
        match mounted {
            Ok(Some(mounted)) => views::place(&area, name, mounted, window, cx),
            Ok(None) => {}
            Err(why) => {
                failed(name, &why, cx);
                continue;
            }
        }
        match View::from_json(dir, view) {
            Ok(view) => views_in_commands.borrow_mut().push(view),
            Err(why) => eprintln!("deep-app: {name} adds nothing to ⌘K: {why}"),
        }
    }
    republish(cx);
    window.refresh();
}
