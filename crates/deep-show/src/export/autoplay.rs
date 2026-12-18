use serde_json::Value;

pub const IGNORED: &str = "web_ignores_autoplay";
pub const EVERY_PIECE: &str = "web_autoplay_every_piece";
pub const NOT_MUTED: &str = "web_autoplay_not_muted";
pub(super) const PLAYERS: [&str; 2] = [IGNORED, NOT_MUTED];

pub(super) fn attribute(doc: &Value, planted: Option<&str>) -> &'static str {
    let holds = |section: &str, kind: &str| {
        let mut of = doc[section].as_object().into_iter().flatten();
        of.any(|(_, of)| of["kind"] == kind)
    };
    let keyed = holds("items", "shell@1")
        || holds("items", "logic@1") && holds("controls", deep_canvas_input::actions::KIND);
    let waits_for_join = deep_net::Config::of(doc).is_some_and(|net| !net.host.is_empty());
    if planted == Some(EVERY_PIECE) || keyed && !waits_for_join {
        " autoplay"
    } else {
        ""
    }
}

pub(super) fn planted(element: &str, planted: &str) -> String {
    match planted {
        IGNORED => element.replace("    this.#alone = this.hasAttribute('autoplay');\n", ""),
        NOT_MUTED => element.replace("!sound || this.#alone", "!sound"),
        _ => element.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::attribute;
    use serde_json::{json, Value};

    fn keyed_game(net: Option<Value>) -> Value {
        let mut items = json!({"rules": {"kind": "logic@1"}});
        if let Some(net) = net {
            items["match"] = net;
        }
        json!({"items": items, "controls": {"moves": {"kind": deep_canvas_input::actions::KIND}}})
    }

    #[test]
    fn a_keyed_game_whose_net_item_names_a_relay_waits_for_its_join_and_one_without_starts() {
        let relayed = keyed_game(Some(
            json!({"kind": "net@1", "params": {"relay": "https://relay.example.org"}}),
        ));
        assert_eq!(
            [
                attribute(&relayed, None),
                attribute(&keyed_game(None), None)
            ],
            ["", " autoplay"]
        );
    }
}
