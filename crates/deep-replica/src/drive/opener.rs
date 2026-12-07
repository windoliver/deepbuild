use std::{cell::RefCell, rc::Rc};

use serde_json::json;

use super::Plant;

pub(super) fn opener(plant: Option<Plant>) -> deep_app::commands::Open {
    let runtimes = RefCell::new(Vec::new());
    Rc::new(move |entry, window, cx| {
        if let deep_app::commands::Entry::Preference { name, .. } = entry {
            deep_app::words::open_preference(name, window, cx);
            return None;
        }
        if let deep_app::commands::Entry::Command { name, action } = entry {
            deep_app::installed::choose_command(name, action, window, cx);
            return None;
        }
        let (Some(mut page), deep_app::commands::Entry::Page { panel, .. }) =
            (entry.page_props(), entry)
        else {
            return None;
        };
        if plant == Some(Plant::PageDropsParam) {
            page["params"] = json!({});
        }
        let mounted = deep_app::new_runtime().and_then(|runtime| {
            let view = deep_app::mount_page(&runtime, panel, &page, window, cx)?;
            runtimes.borrow_mut().push(runtime);
            Ok(view)
        });
        match mounted {
            Ok(view) => Some(view.into()),
            Err(e) => {
                eprintln!("deep-drive: {} didn't open: {e:#}", entry.name());
                None
            }
        }
    })
}
