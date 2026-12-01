use std::collections::BTreeMap;

use serde_json::{json, Map, Value};

pub const PAD_BUTTONS: [&str; 16] = [
    "south", "east", "west", "north", "l1", "r1", "l2", "r2", "select", "start", "l3", "r3", "up",
    "down", "left", "right",
];
pub const FIRST_PAD_CODE: i32 = 1000;

const NAMED_KEYS: [(&str, i32, &str); 53] = [
    ("Enter", 40, "Enter"),
    ("Escape", 41, "Esc"),
    ("Backspace", 42, "Backspace"),
    ("Tab", 43, "Tab"),
    ("Space", 44, "Space"),
    ("Minus", 45, "-"),
    ("Equal", 46, "="),
    ("BracketLeft", 47, "["),
    ("BracketRight", 48, "]"),
    ("Backslash", 49, "\\"),
    ("Semicolon", 51, ";"),
    ("Quote", 52, "'"),
    ("Backquote", 53, "`"),
    ("Comma", 54, ","),
    ("Period", 55, "."),
    ("Slash", 56, "/"),
    ("CapsLock", 57, "Caps Lock"),
    ("Insert", 73, "Insert"),
    ("Home", 74, "Home"),
    ("PageUp", 75, "Page Up"),
    ("Delete", 76, "Delete"),
    ("End", 77, "End"),
    ("PageDown", 78, "Page Down"),
    ("ArrowRight", 79, "→"),
    ("ArrowLeft", 80, "←"),
    ("ArrowDown", 81, "↓"),
    ("ArrowUp", 82, "↑"),
    ("NumLock", 83, "Num Lock"),
    ("NumpadDivide", 84, "Num /"),
    ("NumpadMultiply", 85, "Num *"),
    ("NumpadSubtract", 86, "Num -"),
    ("NumpadAdd", 87, "Num +"),
    ("NumpadEnter", 88, "Num Enter"),
    ("Numpad1", 89, "Num 1"),
    ("Numpad2", 90, "Num 2"),
    ("Numpad3", 91, "Num 3"),
    ("Numpad4", 92, "Num 4"),
    ("Numpad5", 93, "Num 5"),
    ("Numpad6", 94, "Num 6"),
    ("Numpad7", 95, "Num 7"),
    ("Numpad8", 96, "Num 8"),
    ("Numpad9", 97, "Num 9"),
    ("Numpad0", 98, "Num 0"),
    ("NumpadDecimal", 99, "Num ."),
    ("IntlBackslash", 100, "§"),
    ("ControlLeft", 224, "Ctrl"),
    ("ShiftLeft", 225, "Shift"),
    ("AltLeft", 226, "Alt"),
    ("MetaLeft", 227, "Meta"),
    ("ControlRight", 228, "Right Ctrl"),
    ("ShiftRight", 229, "Right Shift"),
    ("AltRight", 230, "Right Alt"),
    ("MetaRight", 231, "Right Meta"),
];

const FIRST_LETTER_CODE: i32 = 4;
const FIRST_DIGIT_CODE: i32 = 30;
const FIRST_FUNCTION_CODE: i32 = 58;

pub fn physical_keys() -> Vec<(String, i32, String)> {
    let letters = ('A'..='Z')
        .zip(FIRST_LETTER_CODE..)
        .map(|(c, code)| (format!("Key{c}"), code, c.to_string()));
    let digits = (1..=10)
        .zip(FIRST_DIGIT_CODE..)
        .map(|(d, code)| (format!("Digit{}", d % 10), code, (d % 10).to_string()));
    let functions = (1..=12)
        .zip(FIRST_FUNCTION_CODE..)
        .map(|(f, code)| (format!("F{f}"), code, format!("F{f}")));
    let named = NAMED_KEYS
        .iter()
        .map(|(name, code, label)| (name.to_string(), *code, label.to_string()));
    letters
        .chain(digits)
        .chain(functions)
        .chain(named)
        .collect()
}

pub fn key_code(name: &str) -> Option<i32> {
    physical_keys()
        .into_iter()
        .find(|(key, _, _)| key == name)
        .map(|(_, code, _)| code)
}

pub fn pad_code(button: &str) -> Option<i32> {
    PAD_BUTTONS
        .iter()
        .position(|b| *b == button)
        .map(|i| FIRST_PAD_CODE + i as i32)
}

#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Bound {
    Key(String),
    Pad(String),
}

pub fn bound_by(code: i32) -> Option<Bound> {
    let pad = usize::try_from(code - FIRST_PAD_CODE)
        .ok()
        .and_then(|i| PAD_BUTTONS.get(i))
        .map(|b| Bound::Pad(b.to_string()));
    pad.or_else(|| {
        physical_keys()
            .into_iter()
            .find(|(_, c, _)| *c == code)
            .map(|(key, _, _)| Bound::Key(key))
    })
}

pub type Layout = BTreeMap<String, String>;

pub fn key_label(name: &str, layout: &Layout) -> String {
    layout.get(name).cloned().unwrap_or_else(|| {
        physical_keys()
            .into_iter()
            .find(|(key, _, _)| key == name)
            .map_or_else(|| name.to_string(), |(_, _, label)| label)
    })
}

pub fn chord_label(chord: &str, layout: &Layout) -> String {
    chord
        .split('+')
        .map(|key| key_label(key, layout))
        .collect::<Vec<_>>()
        .join("+")
}

pub const FAMILIES: [(&str, [&str; 16]); 3] = [
    (
        "letters",
        [
            "(A)",
            "(B)",
            "(X)",
            "(Y)",
            "(LB)",
            "(RB)",
            "(LT)",
            "(RT)",
            "(View)",
            "(Menu)",
            "(LS)",
            "(RS)",
            "(D-pad ↑)",
            "(D-pad ↓)",
            "(D-pad ←)",
            "(D-pad →)",
        ],
    ),
    (
        "letters_a_east",
        [
            "(B)",
            "(A)",
            "(Y)",
            "(X)",
            "(L)",
            "(R)",
            "(ZL)",
            "(ZR)",
            "(−)",
            "(+)",
            "(LS)",
            "(RS)",
            "(D-pad ↑)",
            "(D-pad ↓)",
            "(D-pad ←)",
            "(D-pad →)",
        ],
    ),
    (
        "shapes",
        [
            "(✕)",
            "(○)",
            "(□)",
            "(△)",
            "(L1)",
            "(R1)",
            "(L2)",
            "(R2)",
            "(Create)",
            "(Options)",
            "(L3)",
            "(R3)",
            "(D-pad ↑)",
            "(D-pad ↓)",
            "(D-pad ←)",
            "(D-pad →)",
        ],
    ),
];

pub fn pad_glyph(button: &str, family: Option<&str>) -> Option<&'static str> {
    let glyphs = FAMILIES
        .iter()
        .find(|(name, _)| Some(*name) == family)
        .unwrap_or(&FAMILIES[0])
        .1;
    PAD_BUTTONS
        .iter()
        .position(|b| *b == button)
        .map(|i| glyphs[i])
}

pub fn code_table() -> Value {
    let keys: Map<String, Value> = physical_keys()
        .into_iter()
        .map(|(key, code, _)| (key, json!(code)))
        .collect();
    let pad: Map<String, Value> = PAD_BUTTONS
        .iter()
        .zip(FIRST_PAD_CODE..)
        .map(|(button, code)| (button.to_string(), json!(code)))
        .collect();
    let families: Map<String, Value> = FAMILIES
        .iter()
        .map(|(family, glyphs)| {
            let glyphs: Map<String, Value> = PAD_BUTTONS
                .iter()
                .zip(glyphs)
                .map(|(button, glyph)| (button.to_string(), json!(glyph)))
                .collect();
            (family.to_string(), Value::Object(glyphs))
        })
        .collect();
    json!({"keys": keys, "pad": pad, "families": families})
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_key_and_button_has_one_code_above_zero_and_reads_back_from_it() {
        let keys = physical_keys();
        let mut codes: Vec<i32> = keys.iter().map(|(_, code, _)| *code).collect();
        codes.sort_unstable();
        codes.dedup();
        assert_eq!(codes.len(), keys.len());
        assert!(codes.iter().all(|c| (1..FIRST_PAD_CODE).contains(c)));
        assert_eq!(key_code("KeyW"), Some(26));
        assert_eq!(bound_by(26), Some(Bound::Key("KeyW".into())));
        assert_eq!(pad_code("south"), Some(1000));
        assert_eq!(bound_by(1015), Some(Bound::Pad("right".into())));
        assert_eq!(bound_by(0), None);
        assert_eq!(bound_by(1016), None);
    }

    #[test]
    fn a_layout_relabels_the_physical_key_and_leaves_the_rest_as_printed() {
        let azerty = Layout::from([("KeyW".to_string(), "Z".to_string())]);
        assert_eq!(key_label("KeyW", &azerty), "Z");
        assert_eq!(key_label("KeyL", &azerty), "L");
        assert_eq!(chord_label("ShiftLeft+KeyW", &azerty), "Shift+Z");
        assert_eq!(key_label("KeyW", &Layout::new()), "W");
    }

    #[test]
    fn a_family_gives_each_face_button_its_own_glyph_and_an_unknown_family_reads_the_first() {
        for (_, glyphs) in FAMILIES {
            let mut face = glyphs[..4].to_vec();
            face.sort_unstable();
            face.dedup();
            assert_eq!(face.len(), 4);
        }
        assert_eq!(pad_glyph("south", Some("shapes")), Some("(✕)"));
        assert_eq!(pad_glyph("south", None), Some("(A)"));
        assert_eq!(pad_glyph("south", Some("unheard")), Some("(A)"));
        assert_eq!(pad_glyph("paddle", None), None);
    }
}
