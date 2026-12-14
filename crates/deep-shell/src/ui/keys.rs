use std::any::{Any, TypeId};
use std::fmt;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash)]
pub struct Modifiers {
    pub control: bool,
    pub alt: bool,
    pub shift: bool,
    pub platform: bool,
    pub function: bool,
}

impl Modifiers {
    pub fn none() -> Modifiers {
        Modifiers::default()
    }

    pub fn command() -> Modifiers {
        Modifiers {
            platform: true,
            ..Modifiers::default()
        }
    }

    pub fn secondary_key() -> Modifiers {
        if cfg!(target_os = "macos") {
            Modifiers::command()
        } else {
            Modifiers {
                control: true,
                ..Modifiers::default()
            }
        }
    }

    pub fn shift() -> Modifiers {
        Modifiers {
            shift: true,
            ..Modifiers::default()
        }
    }

    pub fn modified(&self) -> bool {
        self.control || self.alt || self.shift || self.platform || self.function
    }

    pub fn secondary(&self) -> bool {
        if cfg!(target_os = "macos") {
            self.platform
        } else {
            self.control
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum OperatingSystem {
    Mac,
    Windows,
    Linux,
}

impl OperatingSystem {
    pub fn host() -> OperatingSystem {
        if cfg!(target_os = "macos") {
            OperatingSystem::Mac
        } else if cfg!(target_os = "windows") {
            OperatingSystem::Windows
        } else {
            OperatingSystem::Linux
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PlatformInfo {
    pub os: OperatingSystem,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Hash)]
pub struct Keystroke {
    pub modifiers: Modifiers,
    pub key: String,
    pub key_char: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct InvalidKeystroke(pub String);

impl fmt::Display for InvalidKeystroke {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "not a keystroke: {}", self.0)
    }
}

impl std::error::Error for InvalidKeystroke {}

impl Keystroke {
    pub fn parse(source: &str) -> Result<Keystroke, InvalidKeystroke> {
        let os = if cfg!(target_os = "macos") {
            OperatingSystem::Mac
        } else if cfg!(target_os = "windows") {
            OperatingSystem::Windows
        } else {
            OperatingSystem::Linux
        };
        Keystroke::parse_with_os(source, os)
    }

    pub fn parse_with_os(source: &str, os: OperatingSystem) -> Result<Keystroke, InvalidKeystroke> {
        let invalid = || InvalidKeystroke(source.to_string());
        let mut modifiers = Modifiers::default();
        let mut key = None;
        let parts: Vec<&str> = if let Some(head) = source.strip_suffix("--") {
            let mut parts: Vec<&str> = head.split('-').filter(|p| !p.is_empty()).collect();
            parts.push("-");
            parts
        } else {
            source.split('-').collect()
        };
        let last = parts.len().checked_sub(1).ok_or_else(invalid)?;
        for (index, part) in parts.into_iter().enumerate() {
            if part.is_empty() {
                return Err(invalid());
            }
            if index < last {
                match part {
                    "ctrl" | "control" => modifiers.control = true,
                    "alt" | "option" => modifiers.alt = true,
                    "shift" => modifiers.shift = true,
                    "fn" => modifiers.function = true,
                    "cmd" | "super" | "win" => modifiers.platform = true,
                    "secondary" => {
                        if os == OperatingSystem::Mac {
                            modifiers.platform = true
                        } else {
                            modifiers.control = true
                        }
                    }
                    _ => return Err(invalid()),
                }
            } else {
                key = Some(part.to_lowercase());
            }
        }
        let key = key.ok_or_else(invalid)?;
        let key_char = (key.chars().count() == 1 && !modifiers.control && !modifiers.platform)
            .then(|| key.clone());
        Ok(Keystroke {
            modifiers,
            key,
            key_char,
        })
    }

    pub fn unparse(&self, os: OperatingSystem) -> String {
        let mut out = String::new();
        let m = &self.modifiers;
        let platform = match os {
            OperatingSystem::Mac => "cmd-",
            OperatingSystem::Windows => "win-",
            OperatingSystem::Linux => "super-",
        };
        for (on, name) in [
            (m.function, "fn-"),
            (m.control, "ctrl-"),
            (m.alt, "alt-"),
            (m.platform, platform),
            (m.shift, "shift-"),
        ] {
            if on {
                out.push_str(name);
            }
        }
        out.push_str(&self.key);
        out
    }

    fn matches(&self, typed: &Keystroke) -> bool {
        let mut chars = self.key.chars();
        let symbol = chars.next().is_some_and(|c| !c.is_alphanumeric()) && chars.next().is_none();
        let shift = self.modifiers.shift || symbol && typed.modifiers.shift;
        let modifiers = Modifiers {
            shift,
            ..self.modifiers
        };
        modifiers == typed.modifiers && self.key == typed.key
    }
}

impl fmt::Display for Keystroke {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.unparse(OperatingSystem::host()))
    }
}

pub trait Action: Any + 'static {
    fn name(&self) -> &'static str;
    fn boxed_clone(&self) -> Box<dyn Action>;
    fn partial_eq(&self, other: &dyn Action) -> bool;
    fn as_any(&self) -> &dyn Any;
    fn debug_name() -> &'static str
    where
        Self: Sized;
}

impl dyn Action {
    pub fn type_id_of(&self) -> TypeId {
        self.as_any().type_id()
    }
}

impl fmt::Debug for dyn Action {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.name())
    }
}

#[macro_export]
macro_rules! impl_action {
    ($namespace:ident, $name:ident) => {
        impl $crate::ui::Action for $name {
            fn name(&self) -> &'static str {
                concat!(stringify!($namespace), "::", stringify!($name))
            }
            fn boxed_clone(&self) -> Box<dyn $crate::ui::Action> {
                Box::new(self.clone())
            }
            fn partial_eq(&self, other: &dyn $crate::ui::Action) -> bool {
                other.as_any().downcast_ref::<Self>() == Some(self)
            }
            fn as_any(&self) -> &dyn ::std::any::Any {
                self
            }
            fn debug_name() -> &'static str {
                concat!(stringify!($namespace), "::", stringify!($name))
            }
        }
    };
}

#[macro_export]
macro_rules! actions {
    ($namespace:ident, [$($name:ident),* $(,)?]) => {
        $(
            #[derive(Clone, Copy, Debug, Default, PartialEq)]
            pub struct $name;
            $crate::impl_action!($namespace, $name);
        )*
    };
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct NoAction;
crate::impl_action!(zed, NoAction);

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum KeyBindingContextPredicate {
    Identifier(String),
    Equal(String, String),
    NotEqual(String, String),
    Child(
        Box<KeyBindingContextPredicate>,
        Box<KeyBindingContextPredicate>,
    ),
    Not(Box<KeyBindingContextPredicate>),
    And(
        Box<KeyBindingContextPredicate>,
        Box<KeyBindingContextPredicate>,
    ),
    Or(
        Box<KeyBindingContextPredicate>,
        Box<KeyBindingContextPredicate>,
    ),
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct KeyContext {
    identifiers: Vec<String>,
    pairs: Vec<(String, String)>,
}

impl KeyContext {
    pub fn new_with_defaults(os: OperatingSystem) -> KeyContext {
        let mut context = KeyContext::default();
        let name = match os {
            OperatingSystem::Mac => "macos",
            OperatingSystem::Linux => "linux",
            OperatingSystem::Windows => "windows",
        };
        context.set("os", name);
        context
    }

    pub fn parse(source: &str) -> Result<KeyContext, InvalidKeystroke> {
        let mut context = KeyContext::default();
        for word in source.split_whitespace() {
            match word.split_once('=') {
                Some((k, v)) => context.set(k, v),
                None => context.add(word),
            }
        }
        Ok(context)
    }

    pub fn add(&mut self, identifier: impl Into<String>) {
        let identifier = identifier.into();
        if !self.identifiers.contains(&identifier) {
            self.identifiers.push(identifier);
        }
    }

    pub fn set(&mut self, key: impl Into<String>, value: impl Into<String>) {
        let key = key.into();
        self.pairs.retain(|(k, _)| *k != key);
        self.pairs.push((key, value.into()));
    }

    pub fn contains(&self, identifier: &str) -> bool {
        self.identifiers.iter().any(|i| i == identifier)
    }

    fn get(&self, key: &str) -> Option<&str> {
        self.pairs
            .iter()
            .find(|(k, _)| k == key)
            .map(|(_, v)| v.as_str())
    }
}

impl From<&str> for KeyContext {
    fn from(source: &str) -> KeyContext {
        KeyContext::parse(source).unwrap_or_default()
    }
}

impl KeyBindingContextPredicate {
    pub fn parse(source: &str) -> Result<KeyBindingContextPredicate, InvalidKeystroke> {
        let tokens = tokenize(source).ok_or_else(|| InvalidKeystroke(source.to_string()))?;
        let mut at = 0;
        let predicate = parse_binary(&tokens, &mut at, 0)
            .ok_or_else(|| InvalidKeystroke(source.to_string()))?;
        if at != tokens.len() {
            return Err(InvalidKeystroke(source.to_string()));
        }
        Ok(predicate)
    }

    pub fn eval(&self, stack: &[KeyContext]) -> bool {
        let Some(innermost) = stack.last() else {
            return false;
        };
        match self {
            KeyBindingContextPredicate::Identifier(name) => innermost.contains(name),
            KeyBindingContextPredicate::Equal(k, v) => innermost.get(k) == Some(v.as_str()),
            KeyBindingContextPredicate::NotEqual(k, v) => innermost.get(k) != Some(v.as_str()),
            KeyBindingContextPredicate::Not(p) => !p.eval(stack),
            KeyBindingContextPredicate::And(a, b) => a.eval(stack) && b.eval(stack),
            KeyBindingContextPredicate::Or(a, b) => a.eval(stack) || b.eval(stack),
            KeyBindingContextPredicate::Child(parent, child) => {
                child.eval(stack) && (1..stack.len()).rev().any(|end| parent.eval(&stack[..end]))
            }
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
enum Token {
    Word(String),
    Not,
    And,
    Or,
    Child,
    Eq,
    Ne,
    Open,
    Close,
}

fn tokenize(source: &str) -> Option<Vec<Token>> {
    let mut out = Vec::new();
    let mut chars = source.chars().peekable();
    while let Some(&c) = chars.peek() {
        match c {
            ' ' | '\t' => {
                chars.next();
            }
            '(' => {
                chars.next();
                out.push(Token::Open)
            }
            ')' => {
                chars.next();
                out.push(Token::Close)
            }
            '>' => {
                chars.next();
                out.push(Token::Child)
            }
            '!' => {
                chars.next();
                if chars.peek() == Some(&'=') {
                    chars.next();
                    out.push(Token::Ne)
                } else {
                    out.push(Token::Not)
                }
            }
            '=' => {
                chars.next();
                if chars.next() != Some('=') {
                    return None;
                }
                out.push(Token::Eq)
            }
            '&' => {
                chars.next();
                if chars.next() != Some('&') {
                    return None;
                }
                out.push(Token::And)
            }
            '|' => {
                chars.next();
                if chars.next() != Some('|') {
                    return None;
                }
                out.push(Token::Or)
            }
            c if c.is_alphanumeric() || c == '_' || c == '-' => {
                let mut word = String::new();
                while let Some(&c) = chars.peek() {
                    if c.is_alphanumeric() || c == '_' || c == '-' {
                        word.push(c);
                        chars.next();
                    } else {
                        break;
                    }
                }
                out.push(Token::Word(word))
            }
            _ => return None,
        }
    }
    Some(out)
}

fn precedence(token: &Token) -> Option<u8> {
    match token {
        Token::Child => Some(1),
        Token::Or => Some(2),
        Token::And => Some(3),
        Token::Eq | Token::Ne => Some(4),
        _ => None,
    }
}

fn parse_binary(tokens: &[Token], at: &mut usize, floor: u8) -> Option<KeyBindingContextPredicate> {
    let mut left = parse_unary(tokens, at)?;
    while let Some(op) = tokens.get(*at) {
        let Some(p) = precedence(op).filter(|p| *p > floor) else {
            break;
        };
        let op = op.clone();
        *at += 1;
        if matches!(op, Token::Eq | Token::Ne) {
            let KeyBindingContextPredicate::Identifier(key) = left else {
                return None;
            };
            let Some(Token::Word(value)) = tokens.get(*at).cloned() else {
                return None;
            };
            *at += 1;
            left = if op == Token::Eq {
                KeyBindingContextPredicate::Equal(key, value)
            } else {
                KeyBindingContextPredicate::NotEqual(key, value)
            };
            continue;
        }
        let right = parse_binary(tokens, at, p)?;
        left = match op {
            Token::Child => KeyBindingContextPredicate::Child(Box::new(left), Box::new(right)),
            Token::Or => KeyBindingContextPredicate::Or(Box::new(left), Box::new(right)),
            _ => KeyBindingContextPredicate::And(Box::new(left), Box::new(right)),
        };
    }
    Some(left)
}

fn parse_unary(tokens: &[Token], at: &mut usize) -> Option<KeyBindingContextPredicate> {
    let token = tokens.get(*at)?.clone();
    *at += 1;
    match token {
        Token::Not => Some(KeyBindingContextPredicate::Not(Box::new(parse_unary(
            tokens, at,
        )?))),
        Token::Open => {
            let inner = parse_binary(tokens, at, 0)?;
            (tokens.get(*at) == Some(&Token::Close)).then(|| {
                *at += 1;
                inner
            })
        }
        Token::Word(w) => Some(KeyBindingContextPredicate::Identifier(w)),
        _ => None,
    }
}

pub struct KeyBinding {
    keystrokes: Vec<Keystroke>,
    action: Box<dyn Action>,
    predicate: Option<KeyBindingContextPredicate>,
}

impl Clone for KeyBinding {
    fn clone(&self) -> Self {
        KeyBinding {
            keystrokes: self.keystrokes.clone(),
            action: self.action.boxed_clone(),
            predicate: self.predicate.clone(),
        }
    }
}

impl KeyBinding {
    pub fn new<A: Action>(keystrokes: &str, action: A, context: Option<&str>) -> KeyBinding {
        let predicate = context
            .map(|c| KeyBindingContextPredicate::parse(c).expect("a key binding's context parses"));
        KeyBinding::parsed(
            keystrokes,
            Box::new(action),
            predicate,
            OperatingSystem::host(),
        )
        .expect("a key binding's keystrokes parse")
    }

    pub fn load(
        keystrokes: &str,
        action: Box<dyn Action>,
        predicate: Option<std::rc::Rc<KeyBindingContextPredicate>>,
        _use_key_equivalents: bool,
        _action_input: Option<super::element::SharedString>,
        cx: &super::app::App,
    ) -> Result<KeyBinding, InvalidKeystroke> {
        let predicate = predicate.map(std::rc::Rc::unwrap_or_clone);
        KeyBinding::parsed(keystrokes, action, predicate, cx.platform_info().os)
    }

    fn parsed(
        keystrokes: &str,
        action: Box<dyn Action>,
        predicate: Option<KeyBindingContextPredicate>,
        os: OperatingSystem,
    ) -> Result<KeyBinding, InvalidKeystroke> {
        let keystrokes = keystrokes
            .split_whitespace()
            .map(|k| Keystroke::parse_with_os(k, os))
            .collect::<Result<Vec<_>, _>>()?;
        Ok(KeyBinding {
            keystrokes,
            action,
            predicate,
        })
    }

    pub fn keystrokes(&self) -> &[Keystroke] {
        &self.keystrokes
    }

    pub fn action(&self) -> &dyn Action {
        self.action.as_ref()
    }

    pub fn predicate(&self) -> Option<&KeyBindingContextPredicate> {
        self.predicate.as_ref()
    }
}

#[derive(Default)]
pub struct Keymap {
    bindings: Vec<KeyBinding>,
}

pub enum Matched {
    Action(Box<dyn Action>),
    Pending,
    Unbound,
}

impl Keymap {
    pub fn add_bindings(&mut self, bindings: impl IntoIterator<Item = KeyBinding>) {
        self.bindings.extend(bindings);
    }

    pub fn clear(&mut self) {
        self.bindings.clear();
    }

    pub fn bindings(&self) -> &[KeyBinding] {
        &self.bindings
    }

    fn depth(&self, binding: &KeyBinding, stack: &[KeyContext]) -> Option<usize> {
        match &binding.predicate {
            None => Some(0),
            Some(p) => (1..=stack.len()).rev().find(|end| p.eval(&stack[..*end])),
        }
    }

    pub fn match_keystrokes(&self, typed: &[Keystroke], stack: &[KeyContext]) -> Matched {
        let mut best: Option<(usize, usize, &KeyBinding)> = None;
        let mut pending = false;
        for (index, binding) in self.bindings.iter().enumerate() {
            let Some(depth) = self.depth(binding, stack) else {
                continue;
            };
            let n = typed.len().min(binding.keystrokes.len());
            if !binding.keystrokes[..n]
                .iter()
                .zip(typed)
                .all(|(b, t)| b.matches(t))
            {
                continue;
            }
            if binding.keystrokes.len() > typed.len() {
                pending = true;
                continue;
            }
            if binding.keystrokes.len() == typed.len()
                && best.is_none_or(|(d, i, _)| (depth, index) >= (d, i))
            {
                best = Some((depth, index, binding));
            }
        }
        match best {
            Some((_, _, b)) if b.action.as_any().is::<NoAction>() => Matched::Unbound,
            Some((_, _, b)) => Matched::Action(b.action.boxed_clone()),
            None if pending => Matched::Pending,
            None => Matched::Unbound,
        }
    }

    pub fn bindings_for_action<'a>(
        &'a self,
        action: &'a dyn Action,
    ) -> impl 'a + DoubleEndedIterator<Item = &'a KeyBinding> {
        self.bindings
            .iter()
            .filter(move |b| b.action.partial_eq(action))
    }
}

#[cfg(test)]
mod tests {
    use super::{KeyBinding, Keymap, Keystroke, Matched};

    crate::actions!(keys_test, [Bigger, Back]);

    #[test]
    fn a_binding_on_a_symbol_takes_it_typed_with_the_shift_it_needs_and_a_letter_never_widens() {
        let mut keymap = Keymap::default();
        keymap.add_bindings([
            KeyBinding::new("cmd-+", Bigger, None),
            KeyBinding::new("cmd-k", Back, None),
        ]);
        let typed =
            |k: &str| keymap.match_keystrokes(&[Keystroke::parse(k).expect("a keystroke")], &[]);
        assert!(matches!(typed("cmd-shift-+"), Matched::Action(a) if a.as_any().is::<Bigger>()));
        assert!(matches!(typed("cmd-+"), Matched::Action(a) if a.as_any().is::<Bigger>()));
        assert!(matches!(typed("cmd-shift-k"), Matched::Unbound));
        assert!(matches!(typed("cmd-="), Matched::Unbound));
    }
}
