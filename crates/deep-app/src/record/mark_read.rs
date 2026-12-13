use serde_json::Value;

use super::{feed, with_view, Source, READER};

pub fn mark_read(id: &str) {
    if let Some(local) = crate::hub::local() {
        let _ = local("row.read", &serde_json::json!({ "id": id }));
        return;
    }
    let local = READER.with(|cell| matches!(cell.borrow().as_ref(), Some(Source::Local(..))));
    if local {
        let row = with_view(|view| view.table().row_of(id).cloned()).flatten();
        if let Some(mut row) = row {
            row["unread"] = Value::Bool(false);
            row["listed"] = Value::Bool(true);
            let order = with_view(|view| view.table().order_of(id)).flatten();
            if let Some(order) = order {
                row["order"] = Value::String(order);
            }
            let at = with_view(|view| view.log_pos).unwrap_or(0) + 1;
            feed(
                serde_json::json!({"kind": "row.set", "writer": "core", "log_pos": at, "data": row}),
            );
        }
        return;
    }
    let id = id.to_owned();
    std::thread::spawn(move || {
        let marked = crate::hub::HubClient::app()
            .and_then(|mut hub| hub.call("row.read", serde_json::json!({ "id": id })));
        if let Err(error) = marked {
            eprintln!("deep-app: {id} isn't marked read: {error:?}");
        }
    });
}
