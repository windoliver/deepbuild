pub use unicode_math_class::MathClass as Class;

pub fn class_of(c: char) -> Option<Class> {
    match c {
        ':' => Some(Class::Relation),
        '⋯' | '⋱' | '⋰' | '⋮' | '.' | '/' | '\u{22A5}' => Some(Class::Normal),
        '⅋' | '⟇' => Some(Class::Binary),
        '⎰' | '⟅' => Some(Class::Opening),
        '⎱' | '⟆' => Some(Class::Closing),
        c => unicode_math_class::class(c),
    }
}

pub fn is_integral(c: char) -> bool {
    ('∫'..='∳').contains(&c) || ('⨋'..='⨜').contains(&c)
}

#[derive(Clone, Copy, PartialEq, Eq, Debug, Default)]
pub enum Variant {
    #[default]
    Plain,
    Fraktur,
    SansSerif,
    Monospace,
    DoubleStruck,
    Chancery,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug, Default)]
pub struct Look {
    pub variant: Variant,
    pub bold: bool,
    pub italic: Option<bool>,
}

fn is_latin(c: char) -> bool {
    c.is_ascii_alphabetic()
}

fn is_upper_greek(c: char) -> bool {
    matches!(c, 'Α'..='Ω' | '∇' | 'ϴ')
}

fn is_lower_greek(c: char) -> bool {
    matches!(c, 'α'..='ω' | '∂' | 'ϵ' | 'ϑ' | 'ϰ' | 'ϕ' | 'ϱ' | 'ϖ')
}

fn is_greek(c: char) -> bool {
    is_upper_greek(c) || is_lower_greek(c)
}

fn shift(c: char, delta: u32) -> char {
    char::from_u32(c as u32 + delta).unwrap_or(c)
}

fn greek_extra(c: char, base: u32) -> Option<char> {
    let k = match c {
        '∂' => 0,
        'ϵ' => 1,
        'ϑ' => 2,
        'ϰ' => 3,
        'ϕ' => 4,
        'ϱ' => 5,
        'ϖ' => 6,
        _ => return None,
    };
    char::from_u32(base + 0x33 + k)
}

fn alphabet(c: char, base: u32, digits: Option<u32>, greek: Option<u32>) -> char {
    match c {
        'A'..='Z' => shift(c, base - 'A' as u32),
        'a'..='z' => shift(c, base + 26 - 'a' as u32),
        '0'..='9' => digits.map_or(c, |d| shift(c, d - '0' as u32)),
        c => match greek {
            Some(g) => match c {
                'Α'..='Ρ' => shift(c, g - 'Α' as u32),
                'ϴ' => char::from_u32(g + 17).unwrap_or(c),
                'Σ'..='Ω' => shift(c, g - 'Α' as u32),
                '∇' => char::from_u32(g + 25).unwrap_or(c),
                'α'..='ω' => shift(c, g + 26 - 'α' as u32),
                c => greek_extra(c, g).unwrap_or(c),
            },
            None => c,
        },
    }
}

fn italic(c: char) -> char {
    match c {
        'h' => 'ℎ',
        'ı' => '𝚤',
        'ȷ' => '𝚥',
        c => alphabet(c, 0x1D434, None, Some(0x1D6E2)),
    }
}

fn bold(c: char) -> char {
    match c {
        'Ϝ' => '𝟊',
        'ϝ' => '𝟋',
        c => alphabet(c, 0x1D400, Some(0x1D7CE), Some(0x1D6A8)),
    }
}

fn bold_italic(c: char) -> char {
    alphabet(c, 0x1D468, None, Some(0x1D71C))
}

fn script(c: char, bold: bool) -> char {
    if bold {
        return alphabet(c, 0x1D4D0, None, None);
    }
    match c {
        'g' => 'ℊ',
        'H' => 'ℋ',
        'I' => 'ℐ',
        'L' => 'ℒ',
        'R' => 'ℛ',
        'B' => 'ℬ',
        'e' => 'ℯ',
        'E' => 'ℰ',
        'F' => 'ℱ',
        'M' => 'ℳ',
        'o' => 'ℴ',
        c => alphabet(c, 0x1D49C, None, None),
    }
}

fn fraktur(c: char, bold: bool) -> char {
    if bold {
        return alphabet(c, 0x1D56C, None, None);
    }
    match c {
        'H' => 'ℌ',
        'I' => 'ℑ',
        'R' => 'ℜ',
        'Z' => 'ℨ',
        'C' => 'ℭ',
        c => alphabet(c, 0x1D504, None, None),
    }
}

fn double_struck(c: char) -> char {
    match c {
        'C' => 'ℂ',
        'H' => 'ℍ',
        'N' => 'ℕ',
        'P' => 'ℙ',
        'Q' => 'ℚ',
        'R' => 'ℝ',
        'Z' => 'ℤ',
        'π' => 'ℼ',
        'γ' => 'ℽ',
        'Γ' => 'ℾ',
        'Π' => 'ℿ',
        '∑' => '⅀',
        c => alphabet(c, 0x1D538, Some(0x1D7D8), None),
    }
}

fn sans(c: char, bold: bool, italic: bool) -> char {
    match (bold, italic) {
        (false, false) => alphabet(c, 0x1D5A0, Some(0x1D7E2), None),
        (true, false) => alphabet(c, 0x1D5D4, Some(0x1D7EC), Some(0x1D756)),
        (false, true) => alphabet(c, 0x1D608, None, None),
        (true, true) => alphabet(c, 0x1D63C, None, Some(0x1D790)),
    }
}

pub fn styled(c: char, look: Look) -> char {
    let Look {
        variant,
        bold: b,
        italic: i,
    } = look;
    let digit = c.is_ascii_digit();
    match variant {
        Variant::SansSerif if is_latin(c) => return sans(c, b, i != Some(false)),
        Variant::SansSerif if digit => return sans(c, b, false),
        Variant::SansSerif if is_greek(c) => {
            let it = i.unwrap_or(is_lower_greek(c));
            return sans(c, true, it);
        }
        Variant::Fraktur if is_latin(c) => return fraktur(c, b),
        Variant::Monospace if is_latin(c) || digit => {
            return alphabet(c, 0x1D670, Some(0x1D7F6), None)
        }
        Variant::DoubleStruck
            if is_latin(c) || digit || matches!(c, '∑' | 'Γ' | 'Π' | 'γ' | 'π') =>
        {
            return double_struck(c)
        }
        Variant::Chancery if is_latin(c) => return script(c, b),
        _ => {}
    }
    let letter = is_latin(c) || is_greek(c);
    match (b, i) {
        (false, Some(true)) if letter => italic(c),
        (false, None) if is_latin(c) || is_lower_greek(c) => italic(c),
        (true, Some(false)) if letter => bold(c),
        (true, Some(true)) if letter => bold_italic(c),
        (true, None) if is_latin(c) || is_lower_greek(c) => bold_italic(c),
        (true, None) if is_upper_greek(c) => bold(c),
        (true, _) if digit || matches!(c, 'Ϝ' | 'ϝ') => bold(c),
        (_, Some(true) | None) if matches!(c, 'ı' | 'ȷ') => italic(c),
        _ => c,
    }
}
