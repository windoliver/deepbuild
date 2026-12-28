use std::fs;
use std::path::Path;

use super::{Feed, Stdin, SCRIPT};

impl Stdin {
    pub(super) fn text(&self) -> Option<String> {
        match &self.feed {
            Feed::Text(text) => Some(text.clone()),
            Feed::Files(paths) => {
                let mut text = String::new();
                for path in paths {
                    text.push_str(&script_text(
                        path,
                        SCRIPT.saturating_sub(text.len() as u64),
                    )?);
                }
                Some(text)
            }
            Feed::Inherited | Feed::Unknown => None,
        }
    }
}

pub(super) fn script_text(path: &Path, most: u64) -> Option<String> {
    let meta = fs::metadata(path).ok()?;
    if !meta.is_file() || meta.len() > most {
        return None;
    }
    fs::read_to_string(path).ok()
}
