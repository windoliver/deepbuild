enum Yaml {
    Other,
    Name(String),
    List(Vec<Yaml>),
    Map(Vec<(String, Yaml)>),
}

const DEEPEST: usize = 64;
const LONGEST_KEY: usize = 1024;

struct Reader {
    chars: Vec<char>,
    at: usize,
    line: usize,
    depth: usize,
    flows: usize,
    comment: isize,
}

pub(super) fn checks(text: &str) -> Option<(Vec<String>, Vec<String>)> {
    let spec = read(text)?;
    let done = match spec.get("claims").get("done").get("checks") {
        Yaml::List(items) => items.iter().map(Yaml::name).collect::<Option<Vec<_>>>()?,
        _ => Vec::new(),
    };
    let mut named: Vec<String> = match spec.get("checks") {
        Yaml::Map(checks) => checks.iter().map(|(k, _)| k.clone()).collect(),
        _ => Vec::new(),
    };
    for check in &done {
        if !named.contains(check) {
            named.push(check.clone());
        }
    }
    Some((named, done))
}

impl Yaml {
    fn get(&self, key: &str) -> &Yaml {
        match self {
            Yaml::Map(members) => members
                .iter()
                .find(|(k, _)| k == key)
                .map_or(&Yaml::Other, |(_, v)| v),
            _ => &Yaml::Other,
        }
    }

    fn name(&self) -> Option<String> {
        match self {
            Yaml::Name(name) => Some(name.clone()),
            _ => None,
        }
    }
}

fn read(text: &str) -> Option<Yaml> {
    let text = text.replace("\r\n", "\n");
    if text.contains(['\r', '\u{feff}']) {
        return None;
    }
    let mut reader = Reader {
        chars: text.chars().collect(),
        at: 0,
        line: 0,
        depth: 0,
        flows: 0,
        comment: isize::MAX,
    };
    reader.gap()?;
    if reader.marker() && reader.peek() == Some('-') {
        reader.at += 3;
        reader.line_end()?;
    }
    let root = reader.block(-1, false)?;
    reader.gap()?;
    reader.peek().is_none().then_some(root)
}

fn blank(c: Option<char>) -> bool {
    matches!(c, None | Some(' ' | '\t' | '\n'))
}

fn in_flow(c: Option<char>) -> bool {
    matches!(c, Some(',' | '[' | ']' | '{' | '}'))
}

fn name(text: String) -> Option<String> {
    let bare = text.trim_start_matches(['-', '+']);
    let number = bare.starts_with(|c: char| c == '.' || c.is_ascii_digit())
        && (bare.parse::<f64>().is_ok() || bare.starts_with("0x") || bare.starts_with("0o"));
    let word = matches!(
        bare.to_ascii_lowercase().as_str(),
        "" | "~" | "null" | "true" | "false" | ".inf" | ".nan"
    );
    (!number && !word).then_some(text)
}

impl Reader {
    fn peek(&self) -> Option<char> {
        self.ahead(0)
    }

    fn ahead(&self, by: usize) -> Option<char> {
        self.chars.get(self.at + by).copied()
    }

    fn column(&self) -> isize {
        (self.at - self.line) as isize
    }

    fn after_blank(&self) -> bool {
        self.at == 0 || blank(Some(self.chars[self.at - 1]))
    }

    fn marker(&self) -> bool {
        let three = self.chars.get(self.at..self.at + 3);
        self.column() == 0
            && matches!(three, Some(['-', '-', '-'] | ['.', '.', '.']))
            && blank(self.ahead(3))
    }

    fn dash(&self) -> bool {
        self.peek() == Some('-') && blank(self.ahead(1))
    }

    fn gap(&mut self) -> Option<()> {
        self.comment = isize::MAX;
        loop {
            match self.peek() {
                Some(' ') => self.at += 1,
                Some('\n') => {
                    self.at += 1;
                    self.line = self.at;
                }
                Some('#') if self.after_blank() => {
                    self.comment = self.comment.min(self.column());
                    self.skip_line();
                }
                Some('\t') => return None,
                _ => return Some(()),
            }
        }
    }

    fn skip_line(&mut self) {
        while self.peek().is_some_and(|c| c != '\n') {
            self.at += 1;
        }
    }

    fn line_end(&mut self) -> Option<()> {
        while self.peek() == Some(' ') {
            self.at += 1;
        }
        if self.peek() == Some('#') && self.after_blank() {
            self.skip_line();
        }
        matches!(self.peek(), None | Some('\n')).then_some(())
    }

    fn nested<T>(&mut self, read: impl FnOnce(&mut Self) -> Option<T>) -> Option<T> {
        if self.depth == DEEPEST {
            return None;
        }
        self.depth += 1;
        let found = read(self);
        self.depth -= 1;
        found
    }

    fn block(&mut self, floor: isize, keyed: bool) -> Option<Yaml> {
        let line = self.line;
        self.gap()?;
        let column = self.column();
        let beside = keyed && column == floor && self.dash();
        if self.peek().is_none() || (column <= floor && !beside) {
            return Some(Yaml::Other);
        }
        if self.marker() {
            return None;
        }
        if !keyed || self.line != line {
            if self.dash() {
                return self.nested(|r| r.sequence(column));
            }
            let from = self.at;
            if self.key(floor).is_some() {
                self.at = from;
                return self.nested(|r| r.mapping(column));
            }
            self.at = from;
            self.line = from - column as usize;
        }
        if self.comment <= floor {
            return None;
        }
        if matches!(self.peek(), Some('|' | '>')) {
            return self.literal(floor);
        }
        let found = self.value(floor, false)?;
        self.line_end()?;
        Some(found)
    }

    fn sequence(&mut self, column: isize) -> Option<Yaml> {
        let mut items = Vec::new();
        while self.column() == column && self.dash() {
            self.at += 1;
            items.push(self.block(column, false)?);
            self.gap()?;
        }
        (self.column() <= column || self.peek().is_none()).then_some(Yaml::List(items))
    }

    fn mapping(&mut self, column: isize) -> Option<Yaml> {
        let mut members = Vec::new();
        while self.column() == column && self.peek().is_some() {
            if self.marker() {
                return None;
            }
            let key = self.key(column)?;
            let found = self.block(column, true)?;
            add(&mut members, key, found)?;
            self.gap()?;
        }
        (self.column() < column || self.peek().is_none()).then_some(Yaml::Map(members))
    }

    fn key(&mut self, floor: isize) -> Option<String> {
        let (from, line) = (self.at, self.line);
        let key = match self.peek() {
            Some('"' | '\'') => self.quoted(floor)??,
            _ => self.plain(None, false)??,
        };
        while self.peek() == Some(' ') {
            self.at += 1;
        }
        let units: usize = self.chars[from..self.at]
            .iter()
            .map(|c| c.len_utf16())
            .sum();
        let whole = self.line == line && units <= LONGEST_KEY;
        if !whole || self.peek() != Some(':') || !blank(self.ahead(1)) {
            return None;
        }
        self.at += 1;
        Some(key)
    }

    fn value(&mut self, floor: isize, flow: bool) -> Option<Yaml> {
        let found = match self.peek()? {
            open @ ('[' | '{') => {
                self.flows += 1;
                let found = self.nested(|r| match open {
                    '[' => r.flow_list(floor),
                    _ => r.flow_map(floor),
                });
                self.flows -= 1;
                return found;
            }
            '"' | '\'' => self.quoted(floor)?,
            _ => self.plain(Some(floor), flow)?,
        };
        Some(found.map_or(Yaml::Other, Yaml::Name))
    }

    fn flow_list(&mut self, floor: isize) -> Option<Yaml> {
        let mut items = Vec::new();
        while self.flow_next(floor, items.is_empty(), ']')? {
            items.push(self.value(floor, true)?);
        }
        Some(Yaml::List(items))
    }

    fn flow_map(&mut self, floor: isize) -> Option<Yaml> {
        let mut members = Vec::new();
        while self.flow_next(floor, members.is_empty(), '}')? {
            let quoted = matches!(self.peek(), Some('"' | '\''));
            let key = match self.peek() {
                Some('"' | '\'') => self.quoted(floor)??,
                _ => self.plain(Some(floor), true)??,
            };
            self.flow_gap(floor)?;
            let mut found = Yaml::Other;
            if self.peek() == Some(':') {
                self.at += 1;
                if !quoted && !blank(self.peek()) && !in_flow(self.peek()) {
                    return None;
                }
                self.flow_gap(floor)?;
                if !matches!(self.peek(), Some(',' | '}')) {
                    found = self.value(floor, true)?;
                }
            }
            add(&mut members, key, found)?;
        }
        Some(Yaml::Map(members))
    }

    fn flow_next(&mut self, floor: isize, first: bool, close: char) -> Option<bool> {
        if first {
            self.at += 1;
        }
        self.flow_gap(floor)?;
        if !first && self.peek() == Some(',') {
            self.at += 1;
            self.flow_gap(floor)?;
        } else if !first && self.peek() != Some(close) {
            return None;
        }
        let more = self.peek() != Some(close);
        if !more {
            self.at += 1;
        }
        Some(more)
    }

    fn flow_gap(&mut self, floor: isize) -> Option<()> {
        self.gap()?;
        let closes =
            self.flows == 1 && matches!(self.peek(), Some(']' | '}')) && self.column() == floor;
        (!self.marker() && self.comment > floor && (self.column() > floor || closes)).then_some(())
    }

    fn plain(&mut self, floor: Option<isize>, flow: bool) -> Option<Option<String>> {
        let first = self.peek()?;
        let next = self.ahead(1);
        let indicator = matches!(first, '-' | '?' | ':') && (blank(next) || flow && in_flow(next));
        if indicator || blank(Some(first)) || "#&*!|>@`%\"'[]{},".contains(first) {
            return None;
        }
        let (mut text, mut folded, line) = (String::new(), false, self.line);
        while let Some(c) = self.peek() {
            let next = self.ahead(1);
            let ends = match c {
                '#' => self.after_blank(),
                ':' => blank(next) || flow && in_flow(next),
                _ => flow && in_flow(Some(c)),
            };
            if ends {
                break;
            }
            if c != '\n' {
                folded |= self.line != line;
                text.push(c);
                self.at += 1;
                continue;
            }
            let from = (self.at, self.line);
            while matches!(self.peek(), Some('\n' | ' ')) {
                self.at += 1;
                if self.chars[self.at - 1] == '\n' {
                    self.line = self.at;
                }
            }
            let under = floor.is_some_and(|f| self.column() > f) && !self.marker();
            if !under || matches!(self.peek(), None | Some('#')) {
                (self.at, self.line) = from;
                break;
            }
            if self.peek() == Some('\t') {
                return None;
            }
        }
        let text = text.trim_end_matches([' ', '\t']).to_string();
        Some(if folded { None } else { name(text) })
    }

    fn quoted(&mut self, floor: isize) -> Option<Option<String>> {
        let quote = self.peek()?;
        let (mut text, mut exact) = (String::new(), true);
        self.at += 1;
        loop {
            let c = self.peek()?;
            self.at += 1;
            match c {
                '\n' => {
                    exact = false;
                    self.line = self.at;
                    while matches!(self.peek(), Some('\n' | ' ')) {
                        self.at += 1;
                        if self.chars[self.at - 1] == '\n' {
                            self.line = self.at;
                        }
                    }
                    if self.column() <= floor || self.marker() || self.peek() == Some('\t') {
                        return None;
                    }
                }
                '\'' if quote == '\'' && self.peek() == Some('\'') => {
                    self.at += 1;
                    text.push('\'');
                }
                '\\' if quote == '"' => match self.peek()? {
                    '\n' => exact = false,
                    escaped => {
                        self.at += 1;
                        let digits = match escaped {
                            '\\' | '"' | '/' => {
                                text.push(escaped);
                                continue;
                            }
                            'x' => 2,
                            'u' => 4,
                            'U' => 8,
                            c if "0abtnvfre N_LP\t".contains(c) => 0,
                            _ => return None,
                        };
                        exact = false;
                        let code = self.chars.get(self.at..self.at + digits)?;
                        if !code.iter().all(char::is_ascii_hexdigit) {
                            return None;
                        }
                        self.at += digits;
                    }
                },
                c if c == quote => break,
                c => text.push(c),
            }
        }
        Some(if exact { name(text) } else { None })
    }

    fn literal(&mut self, floor: isize) -> Option<Yaml> {
        self.at += 1;
        if matches!(self.peek(), Some('+' | '-')) {
            self.at += 1;
        }
        self.line_end()?;
        if floor < 0 {
            return None;
        }
        let (mut indent, mut widest) = (None, 0);
        while self.peek() == Some('\n') {
            let before = self.at;
            self.at += 1;
            let line = self.at;
            while self.peek() == Some(' ') {
                self.at += 1;
            }
            let column = (self.at - line) as isize;
            if matches!(self.peek(), None | Some('\n')) {
                widest = widest.max(column);
                continue;
            }
            if column <= floor || indent.is_some_and(|i| column < i) {
                self.at = before;
                break;
            }
            if indent.is_none() && widest > column {
                return None;
            }
            indent = indent.or(Some(column));
            self.line = line;
            self.skip_line();
        }
        Some(Yaml::Other)
    }
}

fn add(members: &mut Vec<(String, Yaml)>, key: String, value: Yaml) -> Option<()> {
    if members.iter().any(|(k, _)| *k == key) {
        return None;
    }
    members.push((key, value));
    Some(())
}
