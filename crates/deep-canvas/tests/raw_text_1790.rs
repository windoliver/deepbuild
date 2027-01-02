use deep_canvas::document::canonical;
use serde_json::{json, Value};

const DECOMPOSED: &str = "cafe\u{301} = nothing";
const COMPOSED: &str = "caf\u{e9} = nothing";

#[test]
fn a_code_items_raw_and_a_formulas_source_keep_their_letters_and_other_text_is_composed() {
    let document = json!({"title": DECOMPOSED, "items": {
        "code": {"kind": "text@1", "params": {"code": {"language": "python"}, "raw": DECOMPOSED}},
        "formula": {"kind": "vector@1", "params": {"alt": DECOMPOSED}},
        "label": {"kind": "text@1", "params": {"text": DECOMPOSED}},
    }});
    let kept = canonical(&document).expect("a canonical form");
    let read: Value = serde_json::from_str(&kept.bytes).expect("JSON");
    let text = |path: &str| read.pointer(path).and_then(Value::as_str);
    assert_eq!(text("/items/code/params/raw"), Some(DECOMPOSED));
    assert_eq!(text("/items/formula/params/alt"), Some(DECOMPOSED));
    assert_eq!(text("/items/label/params/text"), Some(COMPOSED));
    assert_eq!(text("/title"), Some(COMPOSED));
    assert_eq!(canonical(&read), Ok(kept));
}
