#[derive(Clone, Copy)]
pub struct Text<'a>(pub &'a [u8]);

pub fn is_js_space(c: u8) -> bool {
    matches!(c, b'\t' | b'\n' | 0x0b | 0x0c | b'\r' | b' ' | 0xa0)
}

impl<'a> Text<'a> {
    pub fn len(self) -> isize {
        self.0.len() as isize
    }

    pub fn get(self, i: isize) -> Option<u8> {
        if i < 0 {
            None
        } else {
            self.0.get(i as usize).copied()
        }
    }

    pub fn is(self, i: isize, c: u8) -> bool {
        self.get(i) == Some(c)
    }

    pub fn any(self, i: isize, set: &[u8]) -> bool {
        self.get(i).is_some_and(|c| set.contains(&c))
    }

    pub fn slice(self, from: isize, to: isize) -> &'a [u8] {
        let from = from.clamp(0, self.len()) as usize;
        let to = to.clamp(0, self.len()) as usize;
        if from >= to {
            &[]
        } else {
            &self.0[from..to]
        }
    }

    pub fn starts(self, at: isize, s: &[u8]) -> bool {
        self.0[at.clamp(0, self.len()) as usize..].starts_with(s)
    }

    pub fn find(self, c: u8, from: isize) -> isize {
        let from = from.max(0);
        if from >= self.len() {
            return -1;
        }
        memchr::memchr(c, &self.0[from as usize..]).map_or(-1, |i| from + i as isize)
    }

    pub fn find_seq(self, s: &[u8], from: isize) -> isize {
        let from = from.clamp(0, self.len());
        memchr::memmem::find(&self.0[from as usize..], s).map_or(-1, |i| from + i as isize)
    }

    pub fn rfind(self, c: u8, from: isize) -> isize {
        if self.0.is_empty() {
            return -1;
        }
        let last = from.clamp(0, self.len() - 1) as usize;
        memchr::memrchr(c, &self.0[..=last]).map_or(-1, |i| i as isize)
    }
}
