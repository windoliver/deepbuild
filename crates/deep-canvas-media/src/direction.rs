use serde_json::{json, Map, Value};

pub const EMOTIONS: [&str; 6] = ["neutral", "calm", "happy", "sad", "excited", "serious"];
const STYLE_MOST: usize = 200;

#[derive(Debug, PartialEq)]
pub struct Refused {
    pub field: &'static str,
    pub why: String,
}

pub fn asked(direction: Option<&Value>) -> Result<Option<Value>, Refused> {
    let Some(direction) = direction else {
        return Ok(None);
    };
    let mut out = Map::new();
    match direction.get("emotion") {
        None => {}
        Some(Value::String(e)) if EMOTIONS.contains(&e.as_str()) => {
            if e != "neutral" {
                out.insert("emotion".into(), json!(e));
            }
        }
        Some(e) => {
            return Err(Refused {
                field: "emotion",
                why: format!("an emotion is one of {}, not {e}", EMOTIONS.join(", ")),
            })
        }
    }
    match direction.get("style") {
        None => {}
        Some(Value::String(s)) if s.chars().count() <= STYLE_MOST => {
            if !s.trim().is_empty() {
                out.insert("style".into(), json!(s));
            }
        }
        Some(s) => {
            return Err(Refused {
                field: "style",
                why: format!("a style is up to {STYLE_MOST} characters of words, not {s}"),
            })
        }
    }
    match direction.get("tags") {
        None => {}
        Some(Value::Array(tags)) => {
            let unbracketed = |t: &&Value| {
                t.as_str()
                    .is_some_and(|t| !t.trim().is_empty() && !t.contains(['[', ']']))
            };
            if let Some(tag) = tags.iter().find(|t| !unbracketed(t)) {
                return Err(Refused {
                    field: "tags",
                    why: format!("a tag is words with no square bracket, not {tag}"),
                });
            }
            if !tags.is_empty() {
                out.insert("tags".into(), json!(tags));
            }
        }
        Some(t) => {
            return Err(Refused {
                field: "tags",
                why: format!("tags is a list of an engine's audio tags, not {t}"),
            })
        }
    }
    Ok((!out.is_empty()).then_some(Value::Object(out)))
}

pub fn tags(asked: Option<&Value>) -> Vec<String> {
    asked
        .and_then(|a| a.get("tags"))
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .map(str::to_string)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_direction_asks_its_emotion_other_than_neutral_its_style_and_its_tags() {
        assert_eq!(asked(None), Ok(None));
        assert_eq!(
            asked(Some(
                &json!({"emotion": "neutral", "style": " ", "tags": []})
            )),
            Ok(None)
        );
        assert_eq!(
            asked(Some(
                &json!({"emotion": "calm", "style": "slowly, as to a child", "tags": ["whispers"]})
            )),
            Ok(Some(
                json!({"emotion": "calm", "style": "slowly, as to a child", "tags": ["whispers"]})
            ))
        );
        assert_eq!(
            asked(Some(&json!({"emotion": "neutral", "tags": ["whispers"]}))),
            Ok(Some(json!({"tags": ["whispers"]})))
        );
    }

    #[test]
    fn each_field_out_of_its_form_is_refused_by_its_name() {
        let field = |d: Value| asked(Some(&d)).unwrap_err().field;
        assert_eq!(field(json!({"emotion": "furious"})), "emotion");
        assert_eq!(field(json!({"style": "x".repeat(201)})), "style");
        assert_eq!(
            asked(Some(&json!({"style": "x".repeat(200)}))).map(|a| a.is_some()),
            Ok(true)
        );
        assert_eq!(field(json!({"tags": ["[whispers]"]})), "tags");
        assert_eq!(field(json!({"tags": [""]})), "tags");
        assert_eq!(field(json!({"tags": "whispers"})), "tags");
    }
}
