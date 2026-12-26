use std::sync::OnceLock;

use crate::{Node, Value};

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

const FLOOR: f64 = 4.5;

pub struct Finding {
    pub code: &'static str,
    pub node: String,
    pub text: String,
}

fn look() -> &'static [(&'static str, [u32; 2]); 2] {
    static LOOK: OnceLock<[(&'static str, [u32; 2]); 2]> = OnceLock::new();
    LOOK.get_or_init(|| {
        let look = deep_canvas_marks::modules::clean();
        [("light", &look.light), ("dark", &look.dark)].map(|(theme, palette)| {
            let role = |name: &str| {
                let [r, g, b] = palette[name];
                u32::from_be_bytes([0, r, g, b])
            };
            (theme, [role("ground"), role("raised")])
        })
    })
}

fn contrast(ink: u32, fill: u32) -> f64 {
    let rgb = |color: u32| {
        let [_, r, g, b] = color.to_be_bytes();
        [r, g, b]
    };
    deep_canvas_marks::look::contrast(rgb(ink), rgb(fill))
}

pub fn findings(tree: &Node) -> Vec<Finding> {
    let mut walk = Walk {
        found: Vec::new(),
        path: Vec::new(),
        read: None,
    };
    walk.node(tree, None, None);
    walk.found
}

fn texts<'a>(node: &'a Node, shown: &mut Vec<&'a str>) {
    if node.kind == "text" {
        shown.extend(node.text.as_deref());
    }
    for child in &node.children {
        texts(child, shown);
    }
}

struct Walk {
    found: Vec<Finding>,
    path: Vec<usize>,
    read: Option<((u32, u32), f64)>,
}

impl Walk {
    fn ratio(&mut self, ink: u32, fill: u32) -> f64 {
        match self.read {
            Some((pair, ratio)) if pair == (ink, fill) => ratio,
            _ => {
                let ratio = contrast(ink, fill);
                self.read = Some(((ink, fill), ratio));
                ratio
            }
        }
    }

    fn place(&self, node: &Node) -> (String, String) {
        match text(node, "id").map(str::to_owned) {
            Some(id) => (format!("the {} {id}", node.kind), id),
            None => {
                let path = self
                    .path
                    .iter()
                    .fold("0".to_owned(), |path, at| format!("{path}/{at}"));
                (format!("the {} at {path}", node.kind), path)
            }
        }
    }

    fn find(&mut self, code: &'static str, node: &Node, what: &str) {
        let (named, place) = self.place(node);
        self.found.push(Finding {
            code,
            node: place,
            text: format!("{code}: {named} {what}"),
        });
    }

    fn node(&mut self, node: &Node, ink: Option<u32>, fill: Option<u32>) {
        let ink = node.op("text_color").and_then(color).or(ink);
        let fill = node.op("bg").and_then(color).or(fill);
        if node.kind == "Button" || node.op("on_click").is_some() {
            let mut names: Vec<&str> = ["label", "accessibility_label"]
                .iter()
                .filter_map(|name| text(node, name))
                .collect();
            texts(node, &mut names);
            names.retain(|name| !name.trim().is_empty());
            if names
                .iter()
                .all(|name| name.trim().eq_ignore_ascii_case(node.kind))
            {
                let why = match names.first() {
                    Some(word) => format!("takes a press and is named only {word:?}, its kind's word"),
                    None => "takes a press and has no name: no text of its own or under it, and no label".to_owned(),
                };
                self.find("no_name", node, &why);
            }
            let focus = node.kind == "Button"
                || node.op("track_focus").and_then(number).is_some()
                    && node.op("tab_stop") != Some(&Value::Flag(false));
            if !focus {
                let why = "takes a press and can't take keyboard focus, so no key reaches it";
                self.find("pointer_only", node, why);
            }
        }
        let text = node
            .text
            .as_deref()
            .filter(|text| node.kind == "text" && !text.trim().is_empty());
        if let (Some(text), Some(ink)) = (text, ink) {
            let worst = match fill {
                Some(fill) => Some((self.ratio(ink, fill), fill, None)),
                None => look()
                    .iter()
                    .flat_map(|(theme, [ground, raised])| {
                        [("ground", *ground), ("raised", *raised)]
                            .map(|(role, fill)| (contrast(ink, fill), fill, Some((role, *theme))))
                    })
                    .min_by(|a, b| a.0.total_cmp(&b.0)),
            };
            if let Some((ratio, fill, look)) = worst.filter(|(ratio, ..)| *ratio < FLOOR) {
                let shown: String = text.chars().take(40).collect();
                let on = match look {
                    Some((role, theme)) => format!(", the look's {role} in {theme},"),
                    None => String::new(),
                };
                let (_, place) = self.place(node);
                self.found.push(Finding {
                    code: "low_contrast",
                    node: place,
                    text: format!("low_contrast: the text {shown:?} draws #{ink:06x} on #{fill:06x}{on} at {ratio:.2}:1, under {FLOOR}:1"),
                });
            }
        }
        for (at, child) in node.children.iter().enumerate() {
            self.path.push(at);
            self.node(child, ink, fill);
            self.path.pop();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn el(kind: &'static str, ops: &[(&'static str, Value)], children: Vec<Node>) -> Node {
        Node {
            kind,
            ops: ops.to_vec(),
            children,
            text: None,
        }
    }

    fn says(text: &str) -> Node {
        Node {
            kind: "text",
            ops: Vec::new(),
            children: Vec::new(),
            text: Some(text.to_owned()),
        }
    }

    fn named(id: &str) -> (&'static str, Value) {
        ("id", Value::Text(id.to_owned()))
    }

    fn codes(tree: &Node) -> Vec<(&'static str, String)> {
        findings(tree)
            .into_iter()
            .map(|finding| (finding.code, finding.node))
            .collect()
    }

    #[test]
    fn a_press_needs_a_name_and_a_key_and_text_its_floor() {
        let press = [
            named("go"),
            ("track_focus", Value::Number(1.)),
            ("on_click", Value::Handler(0)),
        ];
        assert_eq!(
            codes(&el("div", &press, vec![])),
            [("no_name", "go".to_owned())]
        );
        assert!(codes(&el("div", &press, vec![says("Refresh")])).is_empty());
        assert_eq!(
            codes(&el("div", &press, vec![says("div")])),
            [("no_name", "go".to_owned())]
        );
        assert_eq!(
            codes(&el(
                "div",
                &[named("go"), ("on_click", Value::Handler(0))],
                vec![says("Refresh")]
            )),
            [("pointer_only", "go".to_owned())]
        );
        let unstopped = [
            named("go"),
            ("track_focus", Value::Number(1.)),
            ("tab_stop", Value::Flag(true)),
            ("tab_stop", Value::Flag(false)),
            ("on_click", Value::Handler(0)),
        ];
        assert_eq!(
            codes(&el("div", &unstopped, vec![says("Refresh")])),
            [("pointer_only", "go".to_owned())]
        );
        assert_eq!(
            codes(&el("Button", &[named("button")], vec![says("button")])),
            [("no_name", "button".to_owned())]
        );
        let labelled = [
            named("save"),
            ("accessibility_label", Value::Text("Save".to_owned())),
        ];
        assert!(codes(&el("Button", &labelled, vec![])).is_empty());
        let hex = |pair: &str| Value::Text(format!("#{}", pair.repeat(3)));
        let (white, faint, clear, pale) = (hex("ff"), hex("9a"), hex("59"), hex("cc"));
        let on = |ink: &Value| {
            el(
                "div",
                &[("bg", white.clone()), ("text_color", ink.clone())],
                vec![says("Status")],
            )
        };
        assert_eq!(codes(&on(&faint)), [("low_contrast", "0/0".to_owned())]);
        assert!(codes(&on(&clear)).is_empty());
        let found = findings(&el(
            "div",
            &[("text_color", pale.clone())],
            vec![says("Status")],
        ));
        let Value::Text(pale) = pale else {
            unreachable!()
        };
        assert!(
            found[0].text.contains("in light") && found[0].text.contains(&pale),
            "{}",
            found[0].text
        );
        assert!(codes(&el("div", &[("bg", white)], vec![says("Status")])).is_empty());
        assert!(codes(&el("div", &[], vec![says("Status")])).is_empty());
    }
}
