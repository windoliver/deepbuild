use std::fs;
use std::path::PathBuf;

use deep_contracts::{Doc, Node};

use crate::local::user_home_var;

pub(crate) fn account() -> Option<String> {
    let text = fs::read_to_string(PathBuf::from(user_home_var()?).join(".claude.json")).ok()?;
    let settings = Doc::of(&text).ok()?;
    let id = member(member(settings.root(), "oauthAccount")?, "accountUuid")?.str()?;
    (!id.is_empty()).then(|| id.into_owned())
}

fn member<'a>(object: Node<'a>, key: &str) -> Option<Node<'a>> {
    let named = object.members()?.filter(|(name, _)| name == key);
    named.last().map(|(_, value)| value)
}
