fn word(c: char) -> bool {
    c.is_ascii_alphanumeric() || c == '_'
}

pub(super) fn words(text: &str) -> impl Iterator<Item = &str> {
    text.split(|c: char| !word(c)).filter(|w| !w.is_empty())
}

pub(super) fn replaced(text: &str, to: impl Fn(&str, bool) -> Option<String>) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while !rest.is_empty() {
        let (name, after) = rest.split_at(rest.find(|c: char| !word(c)).unwrap_or(rest.len()));
        let member = out.ends_with('.');
        out.push_str(to(name, member).as_deref().unwrap_or(name));
        let (gap, next) = after.split_at(after.find(word).unwrap_or(after.len()));
        out.push_str(gap);
        rest = next;
    }
    out
}

pub fn rename(text: &str, map: &[(&str, &str)]) -> String {
    let to = |name: &str| map.iter().find(|(from, _)| *from == name);
    replaced(text, |name, _| to(name).map(|(_, to)| to.to_string()))
}

pub(super) fn locals(text: &str) -> Vec<String> {
    let mut names = Vec::new();
    let mut declares = false;
    for w in words(text) {
        if declares {
            names.push(w.to_string());
        }
        declares = w == "let" || w == "var";
    }
    names
}

pub fn declared(text: &str) -> Vec<String> {
    let mut out = Vec::new();
    for line in text.lines().filter(|l| !l.starts_with([' ', '\t', '}'])) {
        let line = line
            .rsplit_once(") var")
            .map_or(line.to_string(), |(_, r)| format!("var{r}"));
        let rest = ["struct ", "fn ", "const ", "alias ", "var"]
            .iter()
            .find_map(|k| line.strip_prefix(k));
        let Some(rest) = rest else { continue };
        let rest = rest
            .split_once('>')
            .filter(|_| rest.starts_with('<'))
            .map_or(rest, |(_, r)| r);
        let name: String = rest.trim_start().chars().take_while(|c| word(*c)).collect();
        if !name.is_empty() {
            out.push(name);
        }
    }
    out
}
