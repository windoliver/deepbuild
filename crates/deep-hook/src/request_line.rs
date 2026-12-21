use std::borrow::Cow;
use std::sync::{Arc, Mutex, MutexGuard};

use deep_contracts::{parse_lossy, Doc, Value};

const LATE: &str = ",\"late\":true}\n";

pub(crate) const F_TEST: &str = ",\"f_test\":true";

static PENDING: Mutex<Option<(Arc<String>, String)>> = Mutex::new(None);

pub(crate) fn pending() -> MutexGuard<'static, Option<(Arc<String>, String)>> {
    PENDING.lock().unwrap_or_else(|e| e.into_inner())
}

pub(crate) fn release_pending() {
    if let Some((shared, _)) = pending().as_mut() {
        *shared = Arc::default();
    }
}

pub(crate) fn around(payload: String, fields: &str, end: &str) -> Arc<String> {
    let mut line = payload;
    line.reserve_exact(fields.len() + end.len() + LATE.len());
    line.insert_str(0, fields);
    line.push_str(end);
    Arc::new(line)
}

pub(crate) fn with_f_test(line: &str) -> String {
    [&line[..line.len() - 2], F_TEST, "}\n"].concat()
}

pub(crate) fn mark_late(line: &mut String) {
    line.truncate(line.len() - 2);
    line.push_str(LATE);
}

pub(crate) fn owned(sent: Option<Cow<str>>) -> Option<String> {
    match sent? {
        Cow::Owned(text) => Some(text),
        Cow::Borrowed(_) => None,
    }
}

pub(crate) fn reads_as_an_object(text: &str) -> bool {
    match Doc::of(text) {
        Ok(doc) => doc.root().members().is_some(),
        Err(error) => {
            error.contains("a lone surrogate") && matches!(parse_lossy(text), Ok(Value::Object(_)))
        }
    }
}
