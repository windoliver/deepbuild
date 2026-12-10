pub use deep_panel_runtime::{Node, Value};
use serde_json::json;

pub const ROOT: &str = "0";

pub fn child_key(parent: &str, index: usize) -> String {
    format!("{parent}.{index}")
}

pub fn at<'a>(node: &'a Node, key: &str) -> Option<&'a Node> {
    let mut parts = key.split('.');
    if parts.next() != Some(ROOT) {
        return None;
    }
    parts.try_fold(node, |node, part| {
        node.children.get(part.parse::<usize>().ok()?)
    })
}

pub fn at_mut<'a>(node: &'a mut Node, key: &str) -> Option<&'a mut Node> {
    let mut parts = key.split('.');
    if parts.next() != Some(ROOT) {
        return None;
    }
    parts.try_fold(node, |node, part| {
        node.children.get_mut(part.parse::<usize>().ok()?)
    })
}

pub fn to_json(node: &Node, bounds: &[Option<[f64; 4]>]) -> serde_json::Value {
    json_at(node, bounds, &mut 0, ROOT)
}

fn json_at(
    node: &Node,
    bounds: &[Option<[f64; 4]>],
    at: &mut usize,
    key: &str,
) -> serde_json::Value {
    let mine = bounds.get(*at).copied().flatten();
    *at += 1;
    let children: Vec<serde_json::Value> = node
        .children
        .iter()
        .enumerate()
        .map(|(index, child)| json_at(child, bounds, at, &child_key(key, index)))
        .collect();
    let mut shown = json!({ "kind": node.kind, "key": key, "children": children });
    if let Some(text) = &node.text {
        shown["text"] = json!(text);
    }
    if let Some(rect) = mine {
        shown["bounds"] = json!(rect);
    }
    shown
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Mark {
    Bound(usize),
    Read(usize),
}

pub fn unmark(node: &mut Node) -> Vec<(String, Mark)> {
    let mut marked = Vec::new();
    unmark_at(node, ROOT, &mut marked);
    marked
}

fn unmark_at(node: &mut Node, key: &str, marked: &mut Vec<(String, Mark)>) {
    if let Some(text) = &mut node.text {
        for (sign, made) in [
            ('\u{2}', Mark::Bound as fn(usize) -> Mark),
            ('\u{3}', Mark::Read),
        ] {
            let split = text
                .strip_prefix(sign)
                .and_then(|rest| rest.split_once(sign))
                .and_then(|(digits, after)| Some((digits.parse().ok()?, after.to_owned())));
            if let Some((signal, after)) = split {
                marked.push((key.to_owned(), made(signal)));
                *text = after;
            }
        }
    }
    for (index, child) in node.children.iter_mut().enumerate() {
        unmark_at(child, &child_key(key, index), marked);
    }
}

pub fn texts(node: &Node) -> Vec<String> {
    let mut found = Vec::new();
    texts_at(node, &mut found);
    found
}

fn texts_at(node: &Node, found: &mut Vec<String>) {
    if let (Some(text), "text") = (&node.text, node.kind) {
        found.push(text.clone());
    }
    for child in &node.children {
        texts_at(child, found);
    }
}

pub fn text<'a>(node: &'a Node, name: &str) -> Option<&'a str> {
    match node.op(name) {
        Some(Value::Text(text)) => Some(text),
        _ => None,
    }
}

pub fn number(value: &Value) -> Option<f32> {
    match value {
        Value::Number(number) => Some(*number as f32).filter(|number| number.is_finite()),
        _ => None,
    }
}

pub fn color(value: &Value) -> Option<u32> {
    let Value::Text(hex) = value else {
        return None;
    };
    let digits = hex.strip_prefix('#').filter(|digits| digits.len() == 6)?;
    u32::from_str_radix(digits, 16).ok()
}

pub fn refused_op(op: &serde_json::Value) -> String {
    match (op["prop"].as_str(), op["key"].as_str()) {
        (Some("text"), Some(key)) if !op["value"].is_string() => {
            format!(
                // copy-exception: a refusal's reason, the words the table's sentence quotes
                "node {key}: a text's value is a string, not {}",
                op["value"]
            )
        }
        // copy-exception: a refusal's reason, the words the table's sentence quotes
        (Some("text"), Some(key)) => format!("no text node {key} in the last good tree"),
        // copy-exception: a refusal's reason, the words the table's sentence quotes
        _ => format!("an op is {{key, prop: \"text\", value}}, not {op}"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_color_is_six_hex_digits_and_a_number_is_finite() {
        let [r, g, b] = deep_canvas_marks::modules::clean().light["raised"];
        let value = u32::from_be_bytes([0, r, g, b]);
        assert_eq!(color(&Value::Text(format!("#{value:06x}"))), Some(value));
        for bad in ["red".to_owned(), format!("#{value:06x}80"), String::new()] {
            assert_eq!(color(&Value::Text(bad.clone())), None, "{bad}");
        }
        assert_eq!(color(&Value::Number(1.)), None);
        for bad in [f64::NAN, f64::INFINITY] {
            assert_eq!(number(&Value::Number(bad)), None, "{bad}");
        }
    }

    #[test]
    fn a_key_names_a_node_by_its_place_from_the_root() {
        let leaf = |text: &str| Node {
            kind: "text",
            ops: Vec::new(),
            children: Vec::new(),
            text: Some(text.to_owned()),
        };
        let mut tree = Node {
            kind: "div",
            ops: Vec::new(),
            children: vec![leaf("a"), leaf("b")],
            text: None,
        };
        assert_eq!(
            at(&tree, "0.1").and_then(|node| node.text.as_deref()),
            Some("b")
        );
        assert!(at(&tree, "1.0").is_none());
        at_mut(&mut tree, "0.0").unwrap().text = Some("c".to_owned());
        let shown = to_json(&tree, &[None, Some([1., 2., 3., 4.])]);
        assert_eq!(shown["children"][0]["key"], "0.0");
        assert_eq!(shown["children"][0]["text"], "c");
        assert_eq!(shown["children"][0]["bounds"], json!([1., 2., 3., 4.]));
    }
}
