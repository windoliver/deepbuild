use serde_json::{json, Map, Value};
use std::collections::HashMap;

pub fn first(s: &str) -> String {
    s.split('\n')
        .next()
        .unwrap_or_default()
        .chars()
        .take(500)
        .collect()
}

pub fn q(s: &str) -> String {
    format!("'{}'", s.replace('\\', "\\\\").replace('\'', "\\'"))
}

pub fn describe(l: &Value) -> String {
    let text = |k: &str| l[k].as_str().map(q);
    let own = if let Some(t) = text("testId") {
        format!("getByTestId({t})")
    } else if let Some(t) = text("label") {
        format!("getByLabel({t})")
    } else if let Some(r) = text("role") {
        match text("name") {
            Some(n) => format!("getByRole({r}, {{ name: {n} }})"),
            None => format!("getByRole({r})"),
        }
    } else if let Some(n) = text("name") {
        format!("getByLabel({n}, {{ exact: true }})")
    } else {
        "getByText('')".into()
    };
    match l.get("container").filter(|c| c.is_object()) {
        Some(c) => format!("{}.{own}", describe(c)),
        None => own,
    }
}

pub fn refusal(l: &Value, count: u64) -> Option<String> {
    match count {
        0 => Some(format!("{} matches nothing", describe(l))),
        1 => None,
        n => Some(format!("{} matches {n} elements", describe(l))),
    }
}

fn all(s: &str, ok: impl Fn(char) -> bool) -> bool {
    s.chars().all(ok)
}

fn placeholder(s: &str) -> String {
    let n = s.chars().count();
    let digits = |s: &str| all(s, |c| c.is_ascii_digit());
    let b = s.as_bytes();
    let dated = b.len() >= 11
        && s.get(0..4).is_some_and(digits)
        && b[4] == b'-'
        && s.get(5..7).is_some_and(digits)
        && b[7] == b'-'
        && s.get(8..10).is_some_and(digits)
        && (b[10] == b'T' || b[10] == b't')
        && !s[11..].contains('/');
    if dated || ((10..=13).contains(&n) && digits(s)) {
        return "{time}".into();
    }
    let ulid = |c: char| c.is_ascii_digit() || (c.is_ascii_alphabetic() && !"IiLlOoUu".contains(c));
    if (n >= 8 && all(s, |c| c.is_ascii_hexdigit()))
        || (n == 26 && all(s, ulid))
        || (n == 36 && all(s, |c| c.is_ascii_hexdigit() || c == '-'))
        || (n >= 4 && digits(s))
    {
        return "{id}".into();
    }
    if n >= 20 && all(s, |c| c.is_ascii_alphanumeric() || c == '_' || c == '-') {
        return "{token}".into();
    }
    s.into()
}

fn form_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        match b[i] {
            b'+' => out.push(b' '),
            b'%' => match s.get(i + 1..i + 3).map(|hex| u8::from_str_radix(hex, 16)) {
                Some(Ok(v)) => {
                    out.push(v);
                    i += 2;
                }
                _ => out.push(b'%'),
            },
            c => out.push(c),
        }
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

pub fn route_of(url: &str) -> Value {
    let Some((_, rest)) = url.split_once("://") else {
        return json!({ "path": url, "query": "", "raw": url });
    };
    let rest = rest.split('#').next().unwrap_or_default();
    let (host_path, search) = rest.split_once('?').unwrap_or((rest, ""));
    let path = host_path.find('/').map_or("/", |i| &host_path[i..]);
    let pairs: Vec<(String, String)> = search
        .split('&')
        .filter(|p| !p.is_empty())
        .map(|p| {
            let (k, v) = p.split_once('=').unwrap_or((p, ""));
            (form_decode(k), form_decode(v))
        })
        .collect();
    let mut keys: Vec<&String> = pairs.iter().map(|p| &p.0).collect();
    keys.sort_by(|a, b| a.encode_utf16().cmp(b.encode_utf16()));
    let value = |k: &String| {
        pairs
            .iter()
            .find(|p| &p.0 == k)
            .map(|p| p.1.as_str())
            .unwrap_or_default()
    };
    let query = keys
        .iter()
        .map(|k| format!("{k}={}", placeholder(value(k))))
        .collect::<Vec<_>>()
        .join("&");
    let shown = path
        .split('/')
        .map(placeholder)
        .collect::<Vec<_>>()
        .join("/");
    let raw = if search.is_empty() {
        path.to_owned()
    } else {
        format!("{path}?{search}")
    };
    json!({ "path": shown, "query": query, "raw": raw })
}

pub fn resolve_url(base: &str, to: &str) -> String {
    if to.contains("://") {
        return to.into();
    }
    let origin_end = base.find("://").map_or(0, |i| i + 3);
    let origin = match base[origin_end..].find('/') {
        Some(i) => &base[..origin_end + i],
        None => base,
    };
    if to.starts_with('/') {
        return format!("{origin}{to}");
    }
    let dir = match base[origin.len()..].rfind('/') {
        Some(i) => &base[..origin.len() + i + 1],
        None => return format!("{origin}/{to}"),
    };
    format!("{dir}{to}")
}

fn key(c: &Value) -> String {
    format!(
        "{}|{}|{}",
        c["role"].as_str().unwrap_or_default(),
        c["name"].as_str().unwrap_or_default(),
        c["testId"].as_str().unwrap_or_default()
    )
}

fn bare(c: &Value) -> Value {
    let mut out = Map::new();
    out.insert("role".into(), c["role"].clone());
    out.insert("name".into(), c["name"].clone());
    if c["testId"].as_str().is_some_and(|t| !t.is_empty()) {
        out.insert("testId".into(), c["testId"].clone());
    }
    Value::Object(out)
}

fn by_key(list: &Value) -> Vec<(String, &Value)> {
    let mut out: Vec<(String, &Value)> = Vec::new();
    for c in list.as_array().into_iter().flatten() {
        let k = key(c);
        match out.iter_mut().find(|e| e.0 == k) {
            Some(e) => e.1 = c,
            None => out.push((k, c)),
        }
    }
    out
}

pub fn changed(before: &Value, after: &Value) -> Value {
    let (a, b) = (by_key(before), by_key(after));
    fn find<'a>(list: &[(String, &'a Value)], k: &str) -> Option<&'a Value> {
        list.iter().find(|e| e.0 == k).map(|e| e.1)
    }
    let appeared: Vec<Value> = b
        .iter()
        .filter(|e| find(&a, &e.0).is_none())
        .map(|e| bare(e.1))
        .collect();
    let left: Vec<Value> = a
        .iter()
        .filter(|e| find(&b, &e.0).is_none())
        .map(|e| bare(e.1))
        .collect();
    let moved: Vec<Value> = b
        .iter()
        .filter(|e| find(&a, &e.0).is_some_and(|o| o["state"] != e.1["state"]))
        .map(|e| bare(e.1))
        .collect();
    json!({ "appeared": appeared, "left": left, "changed": moved })
}

pub fn since(animations: &Value, mark: f64) -> Value {
    Value::Array(
        animations
            .as_array()
            .into_iter()
            .flatten()
            .filter(|a| a["at"].as_f64().unwrap_or_default() >= mark)
            .map(|a| {
                let mut a = a.clone();
                if let Some(o) = a.as_object_mut() {
                    o.remove("at");
                }
                a
            })
            .collect(),
    )
}

pub fn spanning(frames: &[Value]) -> Value {
    let mut order: Vec<String> = Vec::new();
    let mut merged: HashMap<String, Value> = HashMap::new();
    for elements in frames {
        let mut seen: HashMap<String, usize> = HashMap::new();
        for e in elements.as_array().into_iter().flatten() {
            let text = |k: &str| e[k].as_str().unwrap_or_default().to_owned();
            let id = format!(
                "{}|{}|{}|{}|{}",
                text("tag"),
                text("role"),
                text("name"),
                text("label"),
                text("testId")
            );
            let n = seen.entry(id.clone()).or_default();
            let k = format!("{id}#{n}");
            *n += 1;
            let Some(m) = merged.get_mut(&k) else {
                order.push(k.clone());
                merged.insert(k, e.clone());
                continue;
            };
            let num = |v: &Value, f: &str| v["box"][f].as_i64().unwrap_or_default();
            let x = num(m, "x").min(num(e, "x"));
            let y = num(m, "y").min(num(e, "y"));
            let right = (num(m, "x") + num(m, "width")).max(num(e, "x") + num(e, "width"));
            let bottom = (num(m, "y") + num(m, "height")).max(num(e, "y") + num(e, "height"));
            m["box"] = json!({ "x": x, "y": y, "width": right - x, "height": bottom - y });
        }
    }
    Value::Array(
        order
            .into_iter()
            .filter_map(|k| merged.remove(&k))
            .collect(),
    )
}

const B64: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

pub fn unbase64(s: &str) -> Vec<u8> {
    let mut table = [255u8; 256];
    for (i, &c) in B64.iter().enumerate() {
        table[c as usize] = i as u8;
    }
    let mut out = Vec::with_capacity(s.len() * 3 / 4);
    let (mut acc, mut bits) = (0u32, 0);
    for &c in s.as_bytes() {
        let v = table[c as usize];
        if v == 255 {
            continue;
        }
        acc = (acc << 6) | u32::from(v);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((acc >> bits) as u8);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_route_reads_ids_tokens_and_times_as_placeholders_with_its_query_sorted() {
        assert_eq!(
            route_of("http://127.0.0.1:5/order/9f8e7d6c5b4a?z=1&b=2024-01-02T03:04:05Z#x"),
            json!({ "path": "/order/{id}", "query": "b={time}&z=1", "raw": "/order/9f8e7d6c5b4a?z=1&b=2024-01-02T03:04:05Z" })
        );
        assert_eq!(
            route_of("http://h/cart"),
            json!({ "path": "/cart", "query": "", "raw": "/cart" })
        );
        assert_eq!(
            route_of("http://h"),
            json!({ "path": "/", "query": "", "raw": "/" })
        );
        assert_eq!(
            route_of("http://h/a/abcdefghijABCDEFGHIJ_-x?t=1700000000123"),
            json!({ "path": "/a/{token}", "query": "t={time}", "raw": "/a/abcdefghijABCDEFGHIJ_-x?t=1700000000123" })
        );
        assert_eq!(
            route_of("about:blank"),
            json!({ "path": "about:blank", "query": "", "raw": "about:blank" })
        );
    }

    #[test]
    fn a_search_for_words_past_ascii_reads_as_it_was_typed() {
        assert_eq!(
            route_of("http://h/find?q=%E6%9D%B1%E4%BA%AC%E9%83%BD%E5%BA%81")["query"],
            "q=東京都庁"
        );
        assert_eq!(route_of("http://h/find?q=5%aé")["query"], "q=5%aé");
    }

    #[test]
    fn a_locator_reads_as_playwright_writes_it_and_refuses_none_or_many() {
        let l = json!({ "role": "button", "name": "Pay", "container": { "role": "region", "name": "Actions" } });
        assert_eq!(
            describe(&l),
            "getByRole('region', { name: 'Actions' }).getByRole('button', { name: 'Pay' })"
        );
        assert_eq!(
            describe(&json!({ "name": "it's" })),
            "getByLabel('it\\'s', { exact: true })"
        );
        assert_eq!(
            refusal(&json!({ "role": "button" }), 3).as_deref(),
            Some("getByRole('button') matches 3 elements")
        );
        assert_eq!(
            refusal(&json!({ "testId": "t" }), 0).as_deref(),
            Some("getByTestId('t') matches nothing")
        );
        assert_eq!(refusal(&json!({ "label": "x" }), 1), None);
    }

    #[test]
    fn controls_that_appeared_left_or_changed_state_are_named() {
        let before = json!([{ "role": "button", "name": "Pay", "testId": null, "state": "a" }, { "role": "button", "name": "Add", "testId": null, "state": "a" }]);
        let after = json!([{ "role": "button", "name": "Add", "testId": null, "state": "b" }, { "role": "status", "name": "Order", "testId": "o", "state": "a" }]);
        assert_eq!(
            changed(&before, &after),
            json!({ "appeared": [{ "role": "status", "name": "Order", "testId": "o" }], "left": [{ "role": "button", "name": "Pay" }], "changed": [{ "role": "button", "name": "Add" }] })
        );
    }

    #[test]
    fn an_elements_box_over_frames_is_the_union_of_where_it_was() {
        let e = |x: i64, w: i64| json!({ "tag": "span", "role": "generic", "name": "Clock", "label": null, "testId": null, "box": { "x": x, "y": 0, "width": w, "height": 10 } });
        assert_eq!(
            spanning(&[json!([e(10, 20)]), json!([e(5, 10)])])[0]["box"],
            json!({ "x": 5, "y": 0, "width": 25, "height": 10 })
        );
    }

    #[test]
    fn urls_resolve_against_the_stack_and_base64_decodes() {
        assert_eq!(
            resolve_url("http://127.0.0.1:9", "/cart"),
            "http://127.0.0.1:9/cart"
        );
        assert_eq!(resolve_url("http://h/a/b", "c"), "http://h/a/c");
        assert_eq!(unbase64("aGVsbG8="), b"hello");
    }
}
