use serde_json::Value;

use super::Via;

pub struct Show {
    pub via: Via,
    pub doc: String,
    pub document: Value,
    pub removes: Vec<String>,
    pub t: i64,
    pub size: Option<[u16; 2]>,
    pub include: Vec<Include>,
    pub check: bool,
    pub dry_run: bool,
    pub claim: Option<String>,
    pub refused: bool,
}

pub enum Include {
    Issues,
    Audit,
    Timing,
    Pixels,
}

pub enum Body {
    Patch(Value),
    Undo { patch: String, of: String },
}
