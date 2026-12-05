use std::collections::BTreeMap;

use super::Row;

pub fn current_in<'r>(revisions: &'r BTreeMap<String, Vec<Row>>, doc: &str) -> Option<&'r Row> {
    revisions.get(doc)?.iter().find(|r| r.state == "current")
}
