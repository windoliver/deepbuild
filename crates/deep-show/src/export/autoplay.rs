use serde_json::Value;

pub const IGNORED: &str = "web_ignores_autoplay";
pub const EVERY_PIECE: &str = "web_autoplay_every_piece";
pub const NOT_MUTED: &str = "web_autoplay_not_muted";

pub(super) fn starts_itself(doc: &Value, planted: Option<&str>) -> bool {
    let holds = |section: &str, kind: &str| {
        let mut of = doc[section].as_object().into_iter().flatten();
        of.any(|(_, of)| of["kind"] == kind)
    };
    let keyed = holds("items", "shell@1")
        || holds("items", "logic@1") && holds("controls", deep_canvas_input::actions::KIND);
    let waits_for_join = deep_net::Config::of(doc).is_some_and(|net| !net.host.is_empty());
    planted == Some(EVERY_PIECE) || keyed && !waits_for_join
}

pub(super) fn planted_element(element: &str, planted: &str) -> String {
    match planted {
        IGNORED => element.replace("    this.#alone = this.hasAttribute('autoplay');\n", ""),
        NOT_MUTED => element.replace("!sound || this.#alone", "!sound"),
        _ => element.to_string(),
    }
}
