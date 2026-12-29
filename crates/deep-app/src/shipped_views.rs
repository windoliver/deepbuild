use std::cell::Cell;
use std::path::{Path, PathBuf};

use deep_shell::ui::*;
use serde_json::Value;

use crate::copy;

pub const CHORD: &str = "Shipped views"; // copy-exception: an action's identity; label() draws it

thread_local! {
    static HIDES_NEEDS_YOU: Cell<Option<bool>> = const { Cell::new(None) };
}

fn layout_path() -> PathBuf {
    crate::hub::root().join("layout.json")
}

pub fn hides_needs_you() -> bool {
    HIDES_NEEDS_YOU.with(|hides| {
        hides.get().unwrap_or_else(|| {
            let read = layout_hides_needs_you(&layout_path());
            hides.set(Some(read));
            read
        })
    })
}

fn layout_hides_needs_you(path: &Path) -> bool {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|text| serde_json::from_str::<Value>(&text).ok())
        .and_then(|layout| {
            layout["hidden"]
                .as_array()
                .map(|hidden| hidden.iter().any(|view| view == "needs-you"))
        })
        .unwrap_or(false)
}

pub(crate) fn read_layout_again() {
    HIDES_NEEDS_YOU.with(|hides| hides.set(None));
}

fn set_aside(path: &Path) -> Result<String, String> {
    let stem = path
        .file_stem()
        .and_then(|stem| stem.to_str())
        .ok_or_else(|| path.display().to_string())?;
    let free = (1..)
        .map(|n| match n {
            1 => format!("{stem}.set-aside.json"),
            n => format!("{stem}.set-aside-{n}.json"),
        })
        .find(|name| !path.with_file_name(name).exists())
        .expect("some numbered name is free");
    std::fs::rename(path, path.with_file_name(&free)).map_err(|error| error.to_string())?;
    Ok(free)
}

pub fn restore(window: &mut Window, cx: &mut App) {
    let folder = crate::hub::root().display().to_string();
    for path in [crate::actions::keymap_path(), layout_path()] {
        if !path.exists() {
            continue;
        }
        let said = match set_aside(&path) {
            Ok(kept) => copy::fill("views.set_aside", &[&kept, &folder]),
            Err(why) => copy::fill("views.not_set_aside", &[&path.display(), &why]),
        };
        crate::notice::show(said, cx);
    }
    HIDES_NEEDS_YOU.with(|hides| hides.set(Some(false)));
    crate::views::installed_views::shipped_needs_you();
    crate::actions::rebind(cx);
    match crate::open::opening() {
        Some(first) => {
            let _ = crate::open::open(&first, window, cx);
        }
        None => crate::open::beside_asks(window, cx),
    }
    cx.refresh_windows();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[std::prelude::v1::test]
    fn a_set_aside_file_keeps_its_bytes_under_a_free_name_beside_it() {
        let folder = std::env::temp_dir().join(format!("shipped-views-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        let layout = folder.join("layout.json");
        std::fs::write(folder.join("layout.set-aside.json"), "older").unwrap();
        std::fs::write(&layout, r#"{"hidden":["needs-you"]}"#).unwrap();
        assert!(layout_hides_needs_you(&layout));
        assert_eq!(set_aside(&layout).as_deref(), Ok("layout.set-aside-2.json"));
        assert!(!layout.exists());
        assert_eq!(
            std::fs::read_to_string(folder.join("layout.set-aside-2.json")).unwrap(),
            r#"{"hidden":["needs-you"]}"#
        );
        assert!(!layout_hides_needs_you(&layout));
        std::fs::remove_dir_all(&folder).unwrap();
    }
}
