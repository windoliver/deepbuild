use std::sync::{Mutex, RwLock};

use deep_canvas_effects::check::CheckOptions;
use deep_canvas_effects::source::FrontEnd;
use deep_canvas_effects::table::Override;

type Reader = Box<dyn Fn(&str) -> Option<String> + Send + Sync>;

// cache: entries 1, bytes the last call's asset paths
static READER: RwLock<Option<Reader>> = RwLock::new(None);
static TABLE: RwLock<Option<&'static Override>> = RwLock::new(None);
// cache: entries one per op table version the calls send, bytes one table each
static TABLES: Mutex<Vec<&'static Override>> = Mutex::new(Vec::new());

pub fn set_reader(r: Reader) {
    *READER.write().unwrap_or_else(|e| e.into_inner()) = Some(r);
}

pub fn read_asset(sha: &str) -> Option<String> {
    READER
        .read()
        .unwrap_or_else(|e| e.into_inner())
        .as_ref()
        .and_then(|r| r(sha))
}

fn interned(t: Override) -> &'static Override {
    let mut held = TABLES.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(t) = held.iter().find(|h| ***h == t) {
        return t;
    }
    // cache: entries one per op table version the calls send, bytes one table each
    let t: &'static Override = Box::leak(Box::new(t));
    held.push(t);
    t
}

pub fn set_op_table(t: Option<Override>) {
    *TABLE.write().unwrap_or_else(|e| e.into_inner()) = t.map(interned);
}

pub fn op_table() -> Option<&'static Override> {
    *TABLE.read().unwrap_or_else(|e| e.into_inner())
}

pub fn checking() -> CheckOptions {
    CheckOptions {
        table: op_table(),
        ..Default::default()
    }
}

pub fn front_end() -> FrontEnd {
    FrontEnd {
        lower: crate::lower,
        lower_function: crate::lower_function,
        read: read_asset,
        op_table,
    }
}
