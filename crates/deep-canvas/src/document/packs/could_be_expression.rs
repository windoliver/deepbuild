use super::{well_named_member, Tokens};

pub(super) fn could_be_expression(text: &str) -> bool {
    struct Open {
        close: Option<char>,
        call: bool,
        asks: usize,
        compared: bool,
    }
    let open = |close, call| Open {
        close: Some(close),
        call,
        asks: 0,
        compared: false,
    };
    let mut stack = vec![Open {
        close: None,
        call: false,
        asks: 0,
        compared: false,
    }];
    let mut operand = true;
    let mut tokens = Tokens::of(text).peekable();
    while let Some(t) = tokens.next() {
        let Ok(t) = t else { return false };
        let Some(top) = stack.last_mut() else {
            return false;
        };
        operand = match (operand, t.as_str()) {
            (true, "-" | "!") => true,
            (true, "(") => {
                stack.push(open(')', false));
                true
            }
            (true, _) if t.parse::<f64>().is_ok() || t == "pi" || t == "tau" => false,
            (true, _) if well_named_member(&t) => {
                if matches!(tokens.peek(), Some(Ok(p)) if p == "(") {
                    tokens.next();
                    if matches!(tokens.peek(), Some(Ok(p)) if p == ")") {
                        tokens.next();
                        false
                    } else {
                        stack.push(open(')', true));
                        true
                    }
                } else {
                    false
                }
            }
            (true, _) => return false,
            (false, ")" | "]") => {
                if top.close != t.chars().next() || top.asks > 0 {
                    return false;
                }
                stack.pop();
                false
            }
            (false, "[") => {
                stack.push(open(']', false));
                true
            }
            (false, ".") => match tokens.next() {
                Some(Ok(m)) if well_named_member(&m) => false,
                _ => return false,
            },
            (false, "+" | "-" | "*" | "/" | "%") => true,
            (false, "==" | "!=" | "<" | "<=" | ">" | ">=") => {
                if top.compared {
                    return false;
                }
                top.compared = true;
                true
            }
            (false, "&&" | "||" | "?" | ":" | ",") => {
                match t.as_str() {
                    "?" => top.asks += 1,
                    ":" if top.asks == 0 => return false,
                    ":" => top.asks -= 1,
                    "," if !top.call || top.asks > 0 => return false,
                    _ => {}
                }
                top.compared = false;
                true
            }
            _ => return false,
        };
    }
    !operand && stack.len() == 1 && stack[0].asks == 0
}
