use serde_json::{json, Value};

use super::write::escape;

pub const STILL: &str = "share.png";
pub const SIZE: [u16; 2] = [1200, 630];
const TITLE_MOST: usize = 70;
const DESCRIPTION_MOST: usize = 200;

pub struct Card {
    pub url: Option<String>,
    pub title: String,
    pub description: String,
    pub still: Value,
    pub size: [u16; 2],
}

pub struct Made {
    pub sha256: String,
    pub tool: String,
    pub version: String,
    pub model: String,
}

#[derive(Clone, Copy, Default, PartialEq, Eq)]
pub struct Plant {
    pub relative_image: bool,
    pub unescaped: bool,
}

fn refused(code: &str, field: &str, why: String) -> Value {
    json!({"outcome": "refused", "code": code, "field": field, "why": why})
}

pub fn card(doc: &Value, share: &Value) -> Result<Option<Card>, Value> {
    if share.is_null() {
        return Ok(None);
    }
    if !share.is_object() {
        return Err(refused(
            "share_field",
            "share",
            "share is an object: {url, title, description, still, size}".into(),
        ));
    }
    let text = |key: &str| match share.get(key) {
        None | Some(Value::Null) => Ok(None),
        Some(Value::String(s)) => Ok(Some(s.clone())),
        Some(_) => Err(refused(
            "share_field",
            &format!("share.{key}"),
            format!("share.{key} is a string"),
        )),
    };
    let url = text("url")?;
    if let Some(u) = &url {
        let host = u.strip_prefix("https://").unwrap_or_default();
        if host.is_empty() || host.starts_with('/') || u.chars().any(char::is_whitespace) {
            return Err(refused(
                "share_url",
                "share.url",
                format!("share.url is an absolute https URL, and {u} isn't"),
            ));
        }
    }
    let title = text("title")?.unwrap_or_else(|| {
        doc["title"]
            .as_str()
            .unwrap_or("DeepBuild piece")
            .to_string()
    });
    let description = text("description")?.unwrap_or_default();
    for (field, value, most) in [
        ("share.title", &title, TITLE_MOST),
        ("share.description", &description, DESCRIPTION_MOST),
    ] {
        let n = value.chars().count();
        if n > most {
            return Err(refused(
                "share_too_long",
                field,
                format!("{field} holds at most {most} characters, and has {n}"),
            ));
        }
        if let Some(kind) = personal(value) {
            return Err(refused(
                "share_redaction",
                field,
                format!(
                    "{field} holds {kind}, which the export's redaction scan keeps off the bundle"
                ),
            ));
        }
    }
    let still = match share.get("still") {
        None | Some(Value::Null) => json!(0),
        Some(v @ Value::Number(n)) if n.as_i64().is_some() => v.clone(),
        Some(v @ Value::String(_)) => v.clone(),
        Some(Value::Object(o)) if o.get("marker").is_some_and(Value::is_string) => json!(o),
        Some(Value::Object(o))
            if o.get("t")
                .is_some_and(|t| t.is_string() || t.as_i64().is_some()) =>
        {
            o["t"].clone()
        }
        Some(_) => {
            return Err(refused(
                "share_field",
                "share.still",
                "share.still is a time (flicks or a literal such as 3s) or a marker".into(),
            ))
        }
    };
    let size = match share.get("size") {
        None | Some(Value::Null) => SIZE,
        Some(v) => {
            let side = |i: usize| {
                v.get(i)?
                    .as_u64()
                    .and_then(|n| u16::try_from(n).ok())
                    .filter(|n| *n > 0)
            };
            match (v.as_array().map(Vec::len), side(0), side(1)) {
                (Some(2), Some(w), Some(h)) => [w, h],
                _ => {
                    return Err(refused(
                        "share_field",
                        "share.size",
                        "share.size is [width, height], each 1 to 65535".into(),
                    ))
                }
            }
        }
    };
    Ok(Some(Card {
        url,
        title,
        description,
        still,
        size,
    }))
}

pub fn personal(text: &str) -> Option<&'static str> {
    const SHAPES: [&str; 9] = [
        "sk-",
        "ghp_",
        "gho_",
        "github_pat_",
        "xoxb-",
        "xoxp-",
        "AKIA",
        "Bearer ",
        "-----BEGIN",
    ];
    let token = |c: char| c.is_ascii_alphanumeric() || c == '_' || c == '-';
    let keyed = SHAPES.iter().any(|shape| {
        text.match_indices(shape).any(|(at, _)| {
            let starts = text[..at].chars().next_back().is_none_or(|c| !token(c));
            let run = text[at + shape.len()..]
                .chars()
                .take_while(|c| token(*c))
                .count();
            starts && (shape.starts_with('-') || run >= 16)
        })
    });
    if keyed {
        return Some("a value shaped like a secret");
    }
    let word = |c: char| c.is_ascii_alphanumeric() || "._%+-".contains(c);
    for (at, _) in text.match_indices('@') {
        let local = text[..at].chars().rev().take_while(|c| word(*c)).count();
        let domain: String = text[at + 1..]
            .chars()
            .take_while(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '-')
            .collect();
        let dotted = domain
            .trim_end_matches('.')
            .rsplit_once('.')
            .is_some_and(|(head, tld)| {
                !head.is_empty() && tld.len() >= 2 && tld.chars().all(|c| c.is_ascii_alphabetic())
            });
        if local > 0 && dotted {
            return Some("an email address");
        }
    }
    None
}

pub fn made_by(doc: &Value, bundled: &dyn Fn(&str) -> bool) -> Vec<Made> {
    let mut out: Vec<Made> = Vec::new();
    for (_, a) in doc["assets"].as_object().into_iter().flatten() {
        let (Some(sha), m) = (a["sha256"].as_str(), &a["made_by"]) else {
            continue;
        };
        let model = m["model"].as_str().filter(|s| !s.is_empty());
        let Some(model) = model.filter(|_| bundled(sha)) else {
            continue;
        };
        if out.iter().any(|o| o.sha256 == sha) {
            continue;
        }
        out.push(Made {
            sha256: sha.to_string(),
            tool: m["tool"].as_str().unwrap_or_default().to_string(),
            version: m["version"].as_str().unwrap_or_default().to_string(),
            model: model.to_string(),
        });
    }
    out.sort_by(|a, b| a.sha256.cmp(&b.sha256));
    out
}

pub struct Written {
    pub head: String,
    pub foot: String,
    pub tags: Vec<&'static str>,
}

pub fn written(card: &Card, made: &[Made], plant: Plant) -> Written {
    let esc = |s: &str| {
        if plant.unescaped {
            s.to_string()
        } else {
            escape(s)
        }
    };
    let (title, description) = (esc(&card.title), esc(&card.description));
    let mut head =
        format!("<title>{title}</title>\n<meta name=\"description\" content=\"{description}\">\n");
    let mut tags = vec!["title", "description"];
    if let Some(url) = &card.url {
        let image = match plant.relative_image {
            true => STILL.to_string(),
            false => format!("{url}{}{STILL}", if url.ends_with('/') { "" } else { "/" }),
        };
        let [w, h] = card.size;
        head.push_str(&format!(
            "<meta property=\"og:title\" content=\"{title}\">\n\
             <meta property=\"og:description\" content=\"{description}\">\n\
             <meta property=\"og:type\" content=\"website\">\n\
             <meta property=\"og:url\" content=\"{}\">\n\
             <meta property=\"og:image\" content=\"{}\">\n\
             <meta property=\"og:image:width\" content=\"{w}\">\n\
             <meta property=\"og:image:height\" content=\"{h}\">\n\
             <meta name=\"twitter:card\" content=\"summary_large_image\">\n",
            escape(url),
            escape(&image)
        ));
        tags.extend([
            "og:title",
            "og:description",
            "og:type",
            "og:url",
            "og:image",
            "og:image:width",
            "og:image:height",
            "twitter:card",
        ]);
    }
    let foot = match made.is_empty() {
        true => "<footer data-deep-made-by>No asset in this piece was made by a model.</footer>\n"
            .to_string(),
        false => {
            let rows: String = made
                .iter()
                .map(|m| {
                    format!(
                        "<li data-deep-asset=\"{}\">{} {}, model {}</li>",
                        m.sha256,
                        escape(&m.tool),
                        escape(&m.version),
                        escape(&m.model)
                    )
                })
                .collect();
            format!("<footer data-deep-made-by>Made by a model: <ul>{rows}</ul></footer>\n")
        }
    };
    Written { head, foot, tags }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn card_of(share: Value) -> Result<Option<Card>, Value> {
        card(&json!({"title": "The lamp"}), &share)
    }

    #[test]
    fn an_email_in_the_description_is_refused_naming_the_field() {
        let r = card_of(json!({"description": "Write to lamp.owner@example.com please"}));
        let why = r.err().expect("refused");
        assert_eq!(why["field"], "share.description");
        assert_eq!(why["code"], "share_redaction");
    }

    #[test]
    fn an_at_sign_without_a_domain_passes_the_scan() {
        assert_eq!(personal("meet @ the lamp, 3 @ 5"), None);
        assert_eq!(personal("see @lamp on the page"), None);
    }

    #[test]
    fn a_token_shaped_value_is_refused_and_a_word_holding_its_prefix_is_not() {
        let run = "x".repeat(20);
        assert!(personal(&format!("key sk-{run} here")).is_some());
        assert!(personal(&format!("ghp_{run}")).is_some());
        assert_eq!(personal("sk-short"), None);
        assert_eq!(personal("a desk-lamp for a task-based piece"), None);
        assert_eq!(personal("the AKIA word alone"), None);
    }

    #[test]
    fn a_relative_or_plain_http_url_is_refused() {
        for url in ["share/", "http://cards.example.test/", "https:///x"] {
            let why = card_of(json!({"url": url})).err().expect(url);
            assert_eq!(why["field"], "share.url", "{url}");
        }
    }

    #[test]
    fn the_title_defaults_to_the_documents_and_is_capped_at_70() {
        let c = card_of(json!({})).unwrap().unwrap();
        assert_eq!(
            (c.title.as_str(), c.size, c.still.clone()),
            ("The lamp", SIZE, json!(0))
        );
        let long = "x".repeat(71);
        let why = card_of(json!({"title": long})).err().expect("too long");
        assert_eq!(why["field"], "share.title");
    }

    #[test]
    fn the_card_escapes_its_text_and_points_og_image_at_the_url() {
        let c = Card {
            url: Some("https://cards.example.test/lamp".into()),
            title: "a \"</title><script>".into(),
            description: "d & e".into(),
            still: json!(0),
            size: SIZE,
        };
        let w = written(&c, &[], Plant::default());
        assert!(w
            .head
            .contains("<title>a &quot;&lt;/title&gt;&lt;script&gt;</title>"));
        assert!(!w.head.contains("<script"));
        assert!(w.head.contains(
            "<meta property=\"og:image\" content=\"https://cards.example.test/lamp/share.png\">"
        ));
        assert!(w.tags.contains(&"twitter:card"));
        let relative = written(
            &c,
            &[],
            Plant {
                relative_image: true,
                unescaped: false,
            },
        );
        assert!(relative.head.contains("og:image\" content=\"share.png\""));
    }

    #[test]
    fn without_a_url_only_the_title_and_description_are_written() {
        let c = card_of(json!({"description": "a line"})).unwrap().unwrap();
        let w = written(&c, &[], Plant::default());
        assert_eq!(w.tags, ["title", "description"]);
        assert!(!w.head.contains("og:"));
        assert!(w.foot.contains("No asset"));
    }

    #[test]
    fn the_list_reads_made_by_and_never_the_prompt() {
        let doc = json!({"assets": {
            "texture": {"sha256": "aa", "made_by": {"tool": "img", "version": "2.1", "model": "diff-xl", "prompt": "secret words", "synthetic": true}},
            "mesh": {"sha256": "bb", "made_by": {"tool": "mesh-import", "version": "0.9", "synthetic": false}},
            "unused": {"sha256": "cc", "made_by": {"tool": "img", "version": "1", "model": "m"}}
        }, "data": {"ai": ["none"]}});
        let made = made_by(&doc, &|sha| sha != "cc");
        assert_eq!(
            made.iter().map(|m| m.sha256.as_str()).collect::<Vec<_>>(),
            ["aa"]
        );
        let c = card_of(json!({})).unwrap().unwrap();
        let w = written(&c, &made, Plant::default());
        assert!(w
            .foot
            .contains("data-deep-asset=\"aa\">img 2.1, model diff-xl</li>"));
        assert!(!w.foot.contains("secret"));
    }
}
