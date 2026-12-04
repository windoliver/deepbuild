use crate::Pattern;

#[derive(Debug)]
enum Inst {
    Char(Vec<(u32, u32)>),
    Split(usize, usize),
    Jmp(usize),
    Match,
}

#[derive(Default)]
struct Scratch {
    seen: Vec<usize>,
    current: Vec<usize>,
    next: Vec<usize>,
    stack: Vec<usize>,
}

thread_local! {
    static SCRATCH: std::cell::RefCell<Scratch> = std::cell::RefCell::default();
}

fn run(program: &[Inst], text: &str) -> bool {
    SCRATCH.with_borrow_mut(|scratch| {
        let Scratch {
            seen,
            current,
            next,
            stack,
        } = scratch;
        seen.clear();
        seen.resize(program.len(), usize::MAX);
        current.clear();
        let mut add = |list: &mut Vec<usize>, seen: &mut [usize], start: usize, step: usize| {
            stack.push(start);
            while let Some(pc) = stack.pop() {
                if seen[pc] == step {
                    continue;
                }
                seen[pc] = step;
                match program[pc] {
                    Inst::Jmp(to) => stack.push(to),
                    Inst::Split(x, y) => {
                        stack.push(y);
                        stack.push(x);
                    }
                    _ => list.push(pc),
                }
            }
        };
        add(current, seen, 0, 0);
        for (step, c) in text.chars().enumerate() {
            next.clear();
            for &pc in current.iter() {
                if let Inst::Char(ranges) = &program[pc] {
                    if ranges
                        .iter()
                        .any(|&(lo, hi)| (lo..=hi).contains(&(c as u32)))
                    {
                        add(next, seen, pc + 1, step + 1);
                    }
                }
            }
            std::mem::swap(current, next);
            if current.is_empty() {
                return false;
            }
        }
        current.iter().any(|&pc| matches!(program[pc], Inst::Match))
    })
}

enum Re {
    Class(Vec<(u32, u32)>),
    Seq(Vec<Re>),
    Alt(Vec<Re>),
    Repeat(Box<Re>, usize, Option<usize>),
}

fn merged(mut ranges: Vec<(u32, u32)>) -> Vec<(u32, u32)> {
    ranges.sort();
    let mut out: Vec<(u32, u32)> = Vec::new();
    for (lo, hi) in ranges {
        match out.last_mut() {
            Some(last) if lo <= last.1 + 1 => last.1 = last.1.max(hi),
            _ => out.push((lo, hi)),
        }
    }
    out
}

fn complement(ranges: Vec<(u32, u32)>) -> Vec<(u32, u32)> {
    let mut out = Vec::new();
    let mut next = 0;
    for (lo, hi) in merged(ranges) {
        if lo > next {
            out.push((next, lo - 1));
        }
        next = hi + 1;
    }
    if next <= 0x10ffff {
        out.push((next, 0x10ffff));
    }
    out
}

struct Source {
    chars: Vec<char>,
    at: usize,
}

impl Source {
    fn peek(&self) -> Option<char> {
        self.chars.get(self.at).copied()
    }

    fn take(&mut self) -> char {
        self.at += 1;
        self.chars[self.at - 1]
    }

    fn escape(&mut self) -> Vec<(u32, u32)> {
        let digit = vec![(0x30, 0x39)];
        let word = vec![(0x30, 0x39), (0x41, 0x5a), (0x5f, 0x5f), (0x61, 0x7a)];
        let space = vec![
            (0x09, 0x0d),
            (0x20, 0x20),
            (0xa0, 0xa0),
            (0x1680, 0x1680),
            (0x2000, 0x200a),
            (0x2028, 0x2029),
            (0x202f, 0x202f),
            (0x205f, 0x205f),
            (0x3000, 0x3000),
            (0xfeff, 0xfeff),
        ];
        let c = self.take();
        match c {
            'd' => digit,
            'D' => complement(digit),
            'w' => word,
            'W' => complement(word),
            's' => space,
            'S' => complement(space),
            'n' => vec![(10, 10)],
            't' => vec![(9, 9)],
            'r' => vec![(13, 13)],
            'f' => vec![(12, 12)],
            'v' => vec![(11, 11)],
            c => vec![(c as u32, c as u32)],
        }
    }

    fn class(&mut self) -> Re {
        let negated = self.peek() == Some('^');
        if negated {
            self.at += 1;
        }
        let mut ranges = Vec::new();
        while self.peek() != Some(']') {
            let from = match self.take() {
                '\\' => self.escape(),
                c => vec![(c as u32, c as u32)],
            };
            if self.peek() == Some('-') && self.chars.get(self.at + 1).is_some_and(|c| *c != ']') {
                self.at += 1;
                let to = match self.take() {
                    '\\' => self.escape(),
                    c => vec![(c as u32, c as u32)],
                };
                ranges.push((from[0].0, to[0].0));
            } else {
                ranges.extend(from);
            }
        }
        self.at += 1;
        Re::Class(if negated {
            complement(ranges)
        } else {
            merged(ranges)
        })
    }

    fn count(&mut self) -> usize {
        let mut n = 0;
        while let Some(d) = self.peek().and_then(|c| c.to_digit(10)) {
            self.at += 1;
            n = n * 10 + d as usize;
        }
        n
    }

    fn alt(&mut self) -> Re {
        let mut options = vec![self.seq()];
        while self.peek() == Some('|') {
            self.at += 1;
            options.push(self.seq());
        }
        if options.len() == 1 {
            options.pop().expect("one option")
        } else {
            Re::Alt(options)
        }
    }

    fn seq(&mut self) -> Re {
        let mut items = Vec::new();
        while let Some(c) = self.peek().filter(|c| *c != '|' && *c != ')') {
            self.at += 1;
            let mut node = match c {
                '(' => {
                    let inner = self.alt();
                    self.at += 1;
                    inner
                }
                '[' => self.class(),
                '\\' => Re::Class(self.escape()),
                c => Re::Class(vec![(c as u32, c as u32)]),
            };
            match self.peek() {
                Some(q @ ('?' | '*' | '+')) => {
                    self.at += 1;
                    node = Re::Repeat(
                        Box::new(node),
                        usize::from(q == '+'),
                        (q == '?').then_some(1),
                    );
                }
                Some('{') => {
                    self.at += 1;
                    let min = self.count();
                    let mut max = Some(min);
                    if self.peek() == Some(',') {
                        self.at += 1;
                        max = (self.peek() != Some('}')).then(|| self.count());
                    }
                    self.at += 1;
                    node = Re::Repeat(Box::new(node), min, max);
                }
                _ => {}
            }
            items.push(node);
        }
        if items.len() == 1 {
            items.pop().expect("one item")
        } else {
            Re::Seq(items)
        }
    }
}

fn emit(node: &Re, program: &mut Vec<Inst>) {
    match node {
        Re::Class(ranges) => program.push(Inst::Char(ranges.clone())),
        Re::Seq(items) => items.iter().for_each(|item| emit(item, program)),
        Re::Alt(options) => {
            let mut jumps = Vec::new();
            for (k, option) in options.iter().enumerate() {
                if k + 1 < options.len() {
                    let split = program.len();
                    program.push(Inst::Split(split + 1, 0));
                    emit(option, program);
                    jumps.push(program.len());
                    program.push(Inst::Jmp(0));
                    program[split] = Inst::Split(split + 1, program.len());
                } else {
                    emit(option, program);
                }
            }
            for j in jumps {
                program[j] = Inst::Jmp(program.len());
            }
        }
        Re::Repeat(inner, min, max) => {
            for _ in 0..*min {
                emit(inner, program);
            }
            match max {
                None => {
                    let split = program.len();
                    program.push(Inst::Split(0, 0));
                    emit(inner, program);
                    program.push(Inst::Jmp(split));
                    program[split] = Inst::Split(split + 1, program.len());
                }
                Some(max) => {
                    let mut splits = Vec::new();
                    for _ in *min..*max {
                        splits.push(program.len());
                        program.push(Inst::Split(0, 0));
                        emit(inner, program);
                    }
                    for s in splits {
                        program[s] = Inst::Split(s + 1, program.len());
                    }
                }
            }
        }
    }
}

fn compile(pattern: &str) -> Vec<Inst> {
    let chars: Vec<char> = pattern.chars().collect();
    let mut source = Source {
        chars: chars[1..chars.len() - 1].to_vec(),
        at: 0,
    };
    let mut program = Vec::new();
    emit(&source.seq(), &mut program);
    program.push(Inst::Match);
    program
}

pub struct Program {
    source: &'static str,
    compiled: std::sync::OnceLock<Vec<Inst>>,
}

impl Program {
    pub const fn new(source: &'static str) -> Self {
        Program {
            source,
            compiled: std::sync::OnceLock::new(),
        }
    }
}

impl Pattern for Program {
    fn matches(&self, text: &str) -> bool {
        run(self.compiled.get_or_init(|| compile(self.source)), text)
    }
}
