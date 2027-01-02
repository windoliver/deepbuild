//! The Join prompt's words (canvas primitives: Net: relay and Join). The app and the web player
//! each draw the prompt themselves, never the piece; both say the same thing: the relay's host,
//! who sees the copy's network address, for a piece that reads `match.me` that its fog is a
//! courtesy (#552), and, when a Join is refused, why.

use deep_relay::wire::{self, Limits};
use serde_json::{json, Value};

use crate::kind::Config;

/// Where a copy's Join stands.
#[derive(Clone, Debug, PartialEq)]
pub enum State {
    /// Shown, and no person has clicked Join.
    Open,
    /// A person clicked Join; the copy is seated or waits for the match's other copies.
    Joined,
    /// The relay or the copies refused the Join: what the prompt's `refused` holds, and why.
    Refused(Value, String),
    /// The match ended, as `left`, `timeout`, `desync` or `faulted`.
    Ended(String),
}

impl State {
    pub fn name(&self) -> &'static str {
        match self {
            State::Open => "open",
            State::Joined => "joined",
            State::Refused(..) => "refused",
            State::Ended(_) => "ended",
        }
    }
}

/// #552: the line the prompt of a piece that reads `match.me` adds (Net: this copy's player).
pub const COURTESY: &str = "Fog in this piece is a courtesy. Every copy can see everything.";

pub fn readings_line(player: u8) -> String {
    format!("Readings in this piece come from player {player}'s copy.")
}

/// #552: whether a lowered document reads `match.me`: an item's `seen` column (a mark set's or an
/// instancer's), a logic item's fog grid, or any expression, a driver's or an overlay's, that
/// names it.
pub fn reads_me(doc: &Value) -> bool {
    fn walk(v: &Value) -> bool {
        match v {
            Value::String(s) => s.contains("match.me"),
            Value::Array(a) => a.iter().any(walk),
            Value::Object(o) => o
                .iter()
                .any(|(k, v)| (k == "seen" && v.get("array").is_some()) || walk(v)),
            _ => false,
        }
    }
    // #290: a driver's var names it in the document's `drivers`.
    doc.get("drivers").is_some_and(walk)
        || deep_canvas::document::entries_in(doc.get("items")).any(|(_, item)| {
            let p = &item["params"];
            p.get("fog").is_some_and(|f| f.get("grid").is_some()) || walk(item)
        })
}

/// The prompt as its host shows it: `{state, relay, players, courtesy, readings, refused, text}`;
/// `courtesy` and `readings` are its fog and readings lines, else null. `min` is the copies a
/// room's match starts with, `players` where the piece declares one count (#278). A piece that
/// keeps a profile record says its numbers go to the other players (#276).
pub fn prompt(
    host: &str,
    min: u8,
    players: u8,
    courtesy: bool,
    profile: bool,
    readings_from: Option<u8>,
    state: &State,
) -> Value {
    let count = match min < players {
        true => format!("{min} to {players}"),
        false => players.to_string(),
    };
    let mut about = format!(
        "This piece is played by {count} players through the relay {host}. \
         The relay, and on a direct path the other players, see this copy's network address."
    );
    if courtesy {
        about = format!("{about} {COURTESY}");
    }
    if profile {
        about.push_str(" Your profile's numbers go to the other players.");
    }
    let readings = readings_from.map(readings_line);
    if let Some(line) = &readings {
        about = format!("{about} {line}");
    }
    let (refused, text) = match state {
        State::Open => (json!("none"), format!("{about} Click Join to play.")),
        State::Joined => (json!("none"), format!("{about} Joined.")),
        State::Refused(refused, why) => (refused.clone(), format!("The Join was refused. {why}")),
        State::Ended(how) => (json!("none"), format!("{about} The match ended: {how}.")),
    };
    let courtesy = courtesy.then_some(COURTESY);
    json!({"state": state.name(), "relay": host, "players": players, "courtesy": courtesy,
           "readings": readings, "refused": refused, "text": text})
}

pub const FIND_SENDS_HOST: &str = "net_find_sends_host";

pub fn closed_for_finds(host: &str) -> String {
    format!(
        "The relay {host} closed this copy's connection for asking it to find a room too often."
    )
}

pub fn carried_by(cfg: &Config, hello: &Value, protocol: &str) -> Result<Limits, String> {
    let (host, rate) = (&cfg.host, cfg.step_rate);
    wire::speaks(host, hello, protocol)?;
    let (bytes, control) = cfg.largest_frame();
    let Some(limits) = wire::limits(hello) else {
        return Err(format!(
            "The relay {host}'s hello names no limits, and this match needs {rate} frames a second, one a match step, in frames of up to {bytes} bytes."
        ));
    };
    if (limits.frames_per_s as i64) < rate {
        return Err(format!(
            "The relay {host} allows {} frames a second, and this match needs {rate}, one a match step.",
            limits.frames_per_s
        ));
    }
    if limits.frame_bytes < bytes as u64 {
        let entry = match control {
            Some(id) => format!("the largest entry its text control {id} can make"),
            None => "its largest message".to_string(),
        };
        return Err(format!(
            "The relay {host} allows frames of {} bytes, and this piece needs {bytes}: a frame's and a message's headers and {entry}.",
            limits.frame_bytes
        ));
    }
    Ok(limits)
}

pub fn ended(how: &str, detail: &Value, me: u8) -> State {
    let other = detail["player"].as_u64().filter(|p| *p != u64::from(me));
    State::Ended(match (how, other, detail["reason"].as_str()) {
        ("left", Some(p), Some("rate")) => format!(
            "left, since the relay closed player {p}'s connection for passing its rate limit"
        ),
        ("left", Some(p), Some("size")) => format!(
            "left, since the relay closed player {p}'s connection for a frame past its size limit"
        ),
        ("left", Some(p), _) => format!("left, since player {p} left"),
        _ => how.to_string(),
    })
}

/// A relay's refusal of a join, as the prompt says it: `unknown`, `full` or `started`.
pub fn refused_by_relay(host: &str, reason: &str) -> State {
    let why = match reason {
        "unknown" => {
            format!("The relay {host} holds no open match by that ID: it ended or never opened.")
        }
        "full" => format!("Every seat of the match at the relay {host} is taken."),
        "started" => format!("The match at the relay {host} has started."),
        other => format!("The relay {host} refused the join: {other}."),
    };
    State::Refused(json!(reason), why)
}

pub fn server_prompt(host: &str, players: u8, state: &State) -> Value {
    let about = format!(
        "This piece is played on the host {host}, for up to {players} players. The host sees this copy's network address."
    );
    let (refused, text) = match state {
        State::Open => (json!("none"), format!("{about} Click Join to play.")),
        State::Joined => (json!("none"), format!("{about} Joined.")),
        State::Refused(refused, why) => (refused.clone(), format!("The Join was refused. {why}")),
        State::Ended(how) => (json!("none"), format!("{about} The match ended: {how}.")),
    };
    json!({"state": state.name(), "relay": host, "players": players, "refused": refused, "text": text})
}

pub fn refused_by_host(host: &str, why: &Value) -> State {
    let code = why["code"].as_str().unwrap_or("refused");
    let because = match code {
        crate::server::AUTH_FAILED => "it holds no such token".to_string(),
        crate::server::AUTH_TIMEOUT => "no first message reached it in time".to_string(),
        crate::server::SERVER_FULL => "every seat is taken".to_string(),
        crate::server::DIGEST_MISMATCH => format!(
            "this copy's runtime digest {} isn't the host's {}",
            why["theirs"].as_str().unwrap_or("none"),
            why["here"].as_str().unwrap_or("none")
        ),
        other => other.to_string(),
    };
    State::Refused(
        json!(code),
        format!("The host {host} refused it with {code}: {because}."),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_prompt_names_the_relay_host_and_who_sees_the_address() {
        let p = prompt("relay.test:4433", 2, 2, false, false, None, &State::Open);
        let text = p["text"].as_str().unwrap();
        assert!(
            text.contains("relay.test:4433") && text.contains("network address"),
            "{text}"
        );
        assert!(text.contains("played by 2 players"), "{text}");
        // #278: a room's prompt names its range, and `players` stays its seats.
        let room = prompt("relay.test:4433", 2, 8, false, false, None, &State::Open);
        let text = room["text"].as_str().unwrap();
        assert!(text.contains("played by 2 to 8 players"), "{text}");
        assert_eq!(room["players"], json!(8));
        assert_eq!(
            (&p["state"], &p["refused"]),
            (&json!("open"), &json!("none"))
        );
        let r = prompt(
            "relay.test",
            2,
            2,
            false,
            false,
            None,
            &refused_by_relay("relay.test", "started"),
        );
        assert_eq!(
            (&r["state"], &r["refused"]),
            (&json!("refused"), &json!("started"))
        );
        assert!(r["text"].as_str().unwrap().contains("relay.test"));
        assert_eq!(p["courtesy"], Value::Null);
    }

    fn paddle(controls: Value) -> Config {
        let net = json!({"kind": "net@1", "params": {"relay": "https://relay.test:4433"}});
        Config::of(&json!({"items": {"m": net}, "controls": controls})).unwrap()
    }

    fn hello(limits: Value) -> Value {
        let mut hello = json!({"protocol": "relay@1", "digest": wire::digest()});
        if !limits.is_null() {
            hello["limits"] = limits;
        }
        hello
    }

    #[test]
    fn a_relay_whose_limits_cant_carry_the_piece_is_refused_naming_the_limit_and_the_need() {
        let slider = paddle(json!({"paddle": {"kind": "slider", "range": [-1, 1]}}));
        let essay = paddle(json!({"essay": {"kind": "text", "text": {"max_bytes": 16_384}}}));
        let small = hello(json!({"frames_per_s": 240, "frame_bytes": 4096}));
        assert_eq!(
            carried_by(&slider, &small, "relay@1"),
            Ok(Limits {
                frames_per_s: 240,
                frame_bytes: 4096
            })
        );
        let why = carried_by(&essay, &small, "relay@1").unwrap_err();
        let need = essay.largest_frame().0;
        assert!((16_384 + 27..16_384 + 128).contains(&need), "{need}");
        assert!(
            ["relay.test:4433", "4096 bytes", &need.to_string(), "essay"]
                .iter()
                .all(|said| why.contains(said)),
            "{why}"
        );
        let none = carried_by(&slider, &hello(Value::Null), "relay@1").unwrap_err();
        assert!(
            none.contains("no limits") && none.contains("60 frames a second"),
            "{none}"
        );
        let slow = hello(json!({"frames_per_s": 30, "frame_bytes": 65_536}));
        let slow = carried_by(&slider, &slow, "relay@1").unwrap_err();
        assert!(
            slow.contains("30 frames a second") && slow.contains("needs 60"),
            "{slow}"
        );
        let other = carried_by(&slider, &small, "relay@2").unwrap_err();
        assert!(other.contains("not relay@2"), "{other}");
    }

    #[test]
    fn a_match_the_relay_ended_for_its_limits_says_who_and_why() {
        let rate = ended("left", &json!({"player": 2, "reason": "rate"}), 1);
        let text = prompt("relay.test", 2, 2, false, false, None, &rate);
        let text = text["text"].as_str().unwrap();
        assert!(
            text.contains("player 2's") && text.contains("rate limit"),
            "{text}"
        );
        let size = ended("left", &json!({"player": 3, "reason": "size"}), 1);
        assert!(
            matches!(&size, State::Ended(how) if how.contains("player 3") && how.contains("size limit"))
        );
        let own = ended("left", &json!({"player": 1, "reason": "left"}), 1);
        assert_eq!(own, State::Ended("left".into()));
        let timeout = ended("timeout", &json!({"player": 2, "step": 9}), 1);
        assert_eq!(timeout, State::Ended("timeout".into()));
    }

    #[test]
    fn a_piece_that_reads_match_me_says_its_fog_is_a_courtesy() {
        let fog = json!({"items": {"enemies": {"kind": "instance@1", "params":
            {"seen": {"array": "rules.sight", "as": "i32"}}}}});
        let paddle = json!({"items": {"ball": {"kind": "marks@1", "params": {"x": 1}}}});
        assert!(reads_me(&fog) && !reads_me(&paddle));
        // #290: a driver that reads it, as a hidden view's opacity does.
        let driven = json!({"items": {}, "drivers": {"d": {"target": "items/a/hidden_view/opacity",
            "expr": "me", "vars": {"me": "match.me"}}}});
        assert!(reads_me(&driven));
        let p = prompt(
            "relay.test",
            2,
            2,
            reads_me(&fog),
            false,
            None,
            &State::Open,
        );
        assert_eq!(p["courtesy"], json!(COURTESY));
        assert!(p["text"]
            .as_str()
            .unwrap()
            .ends_with(&format!("{COURTESY} Click Join to play.")));
    }
}
