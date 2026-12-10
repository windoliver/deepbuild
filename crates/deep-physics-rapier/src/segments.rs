use serde::ser::{self, Serialize};

pub(crate) struct Seq {
    path: u64,
    glue: Vec<u8>,
    items: Vec<Vec<u8>>,
    hint: usize,
}

#[derive(Default)]
pub(crate) struct Image {
    seqs: Vec<Seq>,
    tail: Vec<u8>,
}

struct Old {
    at: usize,
    key: u64,
    path: Option<u64>,
    glue: Option<Vec<u8>>,
    len: usize,
    items: Vec<(u32, u32)>,
    kept: Vec<u8>,
}

impl Old {
    fn keep(&mut self, i: usize, b: &[u8]) {
        self.kept.extend_from_slice(b);
        self.items.push((i as u32, self.kept.len() as u32));
    }
}

#[derive(Default)]
pub(crate) struct Diff {
    seqs: Vec<Old>,
    count: usize,
    tail: Option<Vec<u8>>,
}

#[derive(Clone, Copy)]
pub(crate) enum Choice<'a> {
    Every,
    Marked(&'a [bool]),
    Kept(usize),
}

pub(crate) trait Filter {
    fn choose(&self, path: &[&'static str]) -> Choice<'_>;
}

fn path_hash(path: &[&'static str]) -> u64 {
    path.iter().fold(0xcbf2_9ce4_8422_2325u64, |h, p| {
        p.bytes().chain(std::iter::once(b'/')).fold(h, |h, b| {
            (h ^ u64::from(b)).wrapping_mul(0x0000_0100_0000_01b3)
        })
    })
}

impl Image {
    pub(crate) fn is_empty(&self) -> bool {
        self.seqs.is_empty() && self.tail.is_empty()
    }

    pub(crate) fn bytes(&self) -> Vec<u8> {
        let mut out = Vec::new();
        for s in &self.seqs {
            out.extend_from_slice(&s.glue);
            varint(&mut out, s.items.len() as u128);
            for i in &s.items {
                out.extend_from_slice(i);
            }
        }
        out.extend_from_slice(&self.tail);
        out
    }

    pub(crate) fn record<T: Serialize + ?Sized>(
        &mut self,
        value: &T,
        after: &[u8],
        filter: &dyn Filter,
    ) -> Result<Diff, postcard::Error> {
        let mut diff = Diff {
            count: self.seqs.len(),
            ..Diff::default()
        };
        let mut w = Walk {
            img: self,
            diff: &mut diff,
            filter,
            path: Vec::new(),
            glue: Vec::new(),
            ordinal: 0,
            buf: Vec::new(),
        };
        value.serialize(&mut w)?;
        let Walk {
            mut glue, ordinal, ..
        } = w;
        glue.extend_from_slice(after);
        for at in ordinal..self.seqs.len() {
            let s = &mut self.seqs[at];
            let mut old = Old {
                at,
                key: s.path,
                path: Some(s.path),
                glue: Some(std::mem::take(&mut s.glue)),
                len: s.items.len(),
                items: Vec::new(),
                kept: Vec::new(),
            };
            for (i, b) in s.items.iter().enumerate() {
                old.keep(i, b);
            }
            diff.seqs.push(old);
        }
        self.seqs.truncate(ordinal);
        if self.tail != glue {
            diff.tail = Some(std::mem::replace(&mut self.tail, glue));
        }
        Ok(diff)
    }

    pub(crate) fn undo(&mut self, d: Diff) {
        if let Some(t) = d.tail {
            self.tail = t;
        }
        self.seqs.truncate(d.count);
        while self.seqs.len() < d.count {
            self.seqs.push(Seq {
                path: 0,
                glue: Vec::new(),
                items: Vec::new(),
                hint: 0,
            });
        }
        for o in d.seqs.into_iter().filter(|o| o.at < d.count) {
            let s = &mut self.seqs[o.at];
            if let Some(p) = o.path {
                s.path = p;
            }
            if let Some(g) = o.glue {
                s.glue = g;
            }
            s.items.resize(o.len, Vec::new());
            let mut from = 0;
            for (i, end) in o.items {
                let b = &o.kept[from..end as usize];
                from = end as usize;
                if let Some(item) = s.items.get_mut(i as usize) {
                    item.clear();
                    item.extend_from_slice(b);
                }
            }
        }
    }
}

impl Diff {
    pub(crate) fn bytes(&self) -> usize {
        let items: usize = self
            .seqs
            .iter()
            .map(|o| o.glue.as_ref().map_or(0, Vec::len) + o.kept.len() + 4 * o.items.len() + 16)
            .sum();
        items + self.tail.as_ref().map_or(0, Vec::len)
    }

    pub(crate) fn forget(&mut self, path: &[&'static str], items: &[bool]) {
        let key = path_hash(path);
        for o in self.seqs.iter_mut().filter(|o| o.key == key) {
            let (mut from, mut kept, mut left) = (0, Vec::new(), Vec::new());
            for &(i, end) in &o.items {
                if !items.get(i as usize).copied().unwrap_or(false) {
                    kept.extend_from_slice(&o.kept[from..end as usize]);
                    left.push((i, kept.len() as u32));
                }
                from = end as usize;
            }
            (o.kept, o.items) = (kept, left);
        }
    }

    pub(crate) fn count_at(&self, path: &[&'static str]) -> u64 {
        let key = path_hash(path);
        self.seqs
            .iter()
            .filter(|o| o.key == key)
            .map(|o| o.items.len() as u64)
            .sum()
    }
}

struct Walk<'a> {
    img: &'a mut Image,
    diff: &'a mut Diff,
    filter: &'a dyn Filter,
    path: Vec<&'static str>,
    glue: Vec<u8>,
    ordinal: usize,
    buf: Vec<u8>,
}

impl<'a> Walk<'a> {
    fn open(&mut self, len: usize) -> Run<'a> {
        let at = self.ordinal;
        self.ordinal += 1;
        let filter: &'a dyn Filter = self.filter;
        let rule = filter.choose(&self.path);
        let path = path_hash(&self.path);
        let glue = std::mem::take(&mut self.glue);
        let mut old = Old {
            at,
            key: path,
            path: None,
            glue: None,
            len: 0,
            items: Vec::new(),
            kept: Vec::with_capacity(self.img.seqs.get(at).map_or(0, |s| s.hint)),
        };
        let fresh = Seq {
            path,
            glue: Vec::new(),
            items: Vec::with_capacity(len),
            hint: 0,
        };
        if at >= self.img.seqs.len() {
            self.img.seqs.push(fresh);
        } else if self.img.seqs[at].path != path {
            let s = std::mem::replace(&mut self.img.seqs[at], fresh);
            old.path = Some(s.path);
            old.glue = Some(s.glue);
            old.len = s.items.len();
            for (i, b) in s.items.iter().enumerate() {
                old.keep(i, b);
            }
        } else {
            old.len = self.img.seqs[at].items.len();
        }
        let s = &mut self.img.seqs[at];
        if s.glue != glue {
            let was = std::mem::replace(&mut s.glue, glue);
            if old.glue.is_none() && at < self.diff.count {
                old.glue = Some(was);
            }
        }
        Run {
            at,
            next: 0,
            old,
            rule,
        }
    }

    fn kept(&mut self) -> bool {
        let Choice::Kept(len) = self.filter.choose(&self.path) else {
            return false;
        };
        let at = self.ordinal;
        let same = self.img.seqs.get(at).is_some_and(|s| {
            at < self.diff.count && s.path == path_hash(&self.path) && s.items.len() >= len
        });
        if same {
            let hint = self.img.seqs[at].hint;
            let mut run = self.open(len);
            run.next = len;
            self.close(run);
            let s = &mut self.img.seqs[at];
            s.hint = s.hint.max(hint);
        }
        same
    }

    fn close(&mut self, mut run: Run<'a>) {
        let s = &mut self.img.seqs[run.at];
        if run.next < s.items.len() {
            if run.old.path.is_none() {
                for (i, b) in s.items.drain(run.next..).enumerate() {
                    run.old.keep(run.next + i, &b);
                }
            } else {
                s.items.truncate(run.next);
            }
        }
        let changed = run.old.path.is_some()
            || run.old.glue.is_some()
            || !run.old.items.is_empty()
            || run.old.len != s.items.len();
        s.hint = run.old.kept.len();
        if changed && run.at < self.diff.count {
            self.diff.seqs.push(run.old);
        }
    }

    fn element<T: Serialize + ?Sized>(
        &mut self,
        run: &mut Run<'a>,
        value: &T,
    ) -> Result<(), postcard::Error> {
        let i = run.next;
        run.next += 1;
        let known = i < self.img.seqs[run.at].items.len() && run.old.path.is_none();
        let wanted = match run.rule {
            Choice::Every | Choice::Kept(_) => true,
            Choice::Marked(m) => m.get(i).copied().unwrap_or(true),
        };
        if known && !wanted {
            return Ok(());
        }
        self.buf.clear();
        self.buf = postcard::to_extend(value, std::mem::take(&mut self.buf))?;
        let s = &mut self.img.seqs[run.at];
        if !known {
            s.items.push(self.buf.clone());
        } else if s.items[i] != self.buf {
            if run.old.path.is_none() {
                run.old.keep(i, &s.items[i]);
            }
            std::mem::swap(&mut s.items[i], &mut self.buf);
        }
        Ok(())
    }
}

struct Run<'a> {
    at: usize,
    next: usize,
    old: Old,
    rule: Choice<'a>,
}

pub(crate) struct Compound<'a, 'b> {
    w: &'a mut Walk<'b>,
    run: Option<Run<'b>>,
}

impl<'a, 'b> Compound<'a, 'b> {
    fn element<T: Serialize + ?Sized>(&mut self, value: &T) -> Result<(), postcard::Error> {
        match self.run.as_mut() {
            Some(run) => self.w.element(run, value),
            None => value.serialize(&mut *self.w),
        }
    }

    fn end(self) -> Result<(), postcard::Error> {
        if let Some(run) = self.run {
            self.w.close(run);
        }
        Ok(())
    }
}

fn varint(out: &mut Vec<u8>, mut v: u128) {
    while v >= 0x80 {
        out.push(v as u8 | 0x80);
        v >>= 7;
    }
    out.push(v as u8);
}

macro_rules! unsigned {
    ($name:ident, $t:ty) => {
        fn $name(self, v: $t) -> Result<(), postcard::Error> {
            varint(&mut self.glue, v as u128);
            Ok(())
        }
    };
}

macro_rules! signed {
    ($name:ident, $t:ty, $u:ty) => {
        fn $name(self, v: $t) -> Result<(), postcard::Error> {
            varint(
                &mut self.glue,
                ((v << 1) ^ (v >> (<$t>::BITS - 1))) as $u as u128,
            );
            Ok(())
        }
    };
}

macro_rules! raw {
    ($name:ident, $t:ty) => {
        fn $name(self, v: $t) -> Result<(), postcard::Error> {
            self.glue.extend_from_slice(&v.to_le_bytes());
            Ok(())
        }
    };
}

impl<'a, 'b> ser::Serializer for &'a mut Walk<'b> {
    type Ok = ();
    type Error = postcard::Error;
    type SerializeSeq = Compound<'a, 'b>;
    type SerializeTuple = Compound<'a, 'b>;
    type SerializeTupleStruct = Compound<'a, 'b>;
    type SerializeTupleVariant = Compound<'a, 'b>;
    type SerializeMap = Compound<'a, 'b>;
    type SerializeStruct = Compound<'a, 'b>;
    type SerializeStructVariant = Compound<'a, 'b>;

    fn serialize_bool(self, v: bool) -> Result<(), postcard::Error> {
        self.glue.push(u8::from(v));
        Ok(())
    }
    raw!(serialize_i8, i8);
    signed!(serialize_i16, i16, u16);
    signed!(serialize_i32, i32, u32);
    signed!(serialize_i64, i64, u64);
    signed!(serialize_i128, i128, u128);
    raw!(serialize_u8, u8);
    unsigned!(serialize_u16, u16);
    unsigned!(serialize_u32, u32);
    unsigned!(serialize_u64, u64);
    unsigned!(serialize_u128, u128);
    raw!(serialize_f32, f32);
    raw!(serialize_f64, f64);

    fn serialize_char(self, v: char) -> Result<(), postcard::Error> {
        let mut b = [0u8; 4];
        self.serialize_str(v.encode_utf8(&mut b))
    }

    fn serialize_str(self, v: &str) -> Result<(), postcard::Error> {
        self.serialize_bytes(v.as_bytes())
    }

    fn serialize_bytes(self, v: &[u8]) -> Result<(), postcard::Error> {
        varint(&mut self.glue, v.len() as u128);
        self.glue.extend_from_slice(v);
        Ok(())
    }

    fn serialize_none(self) -> Result<(), postcard::Error> {
        self.glue.push(0);
        Ok(())
    }

    fn serialize_some<T: Serialize + ?Sized>(self, v: &T) -> Result<(), postcard::Error> {
        self.glue.push(1);
        v.serialize(self)
    }

    fn serialize_unit(self) -> Result<(), postcard::Error> {
        Ok(())
    }

    fn serialize_unit_struct(self, _: &'static str) -> Result<(), postcard::Error> {
        Ok(())
    }

    fn serialize_unit_variant(
        self,
        _: &'static str,
        i: u32,
        _: &'static str,
    ) -> Result<(), postcard::Error> {
        self.serialize_u32(i)
    }

    fn serialize_newtype_struct<T: Serialize + ?Sized>(
        self,
        _: &'static str,
        v: &T,
    ) -> Result<(), postcard::Error> {
        v.serialize(self)
    }

    fn serialize_newtype_variant<T: Serialize + ?Sized>(
        self,
        _: &'static str,
        i: u32,
        variant: &'static str,
        v: &T,
    ) -> Result<(), postcard::Error> {
        varint(&mut self.glue, i as u128);
        self.path.push(variant);
        let r = v.serialize(&mut *self);
        self.path.pop();
        r
    }

    fn serialize_seq(self, len: Option<usize>) -> Result<Compound<'a, 'b>, postcard::Error> {
        let len = len.ok_or(postcard::Error::SerializeSeqLengthUnknown)?;
        let run = self.open(len);
        Ok(Compound {
            w: self,
            run: Some(run),
        })
    }

    fn serialize_tuple(self, _: usize) -> Result<Compound<'a, 'b>, postcard::Error> {
        Ok(Compound { w: self, run: None })
    }

    fn serialize_tuple_struct(
        self,
        _: &'static str,
        _: usize,
    ) -> Result<Compound<'a, 'b>, postcard::Error> {
        Ok(Compound { w: self, run: None })
    }

    fn serialize_tuple_variant(
        self,
        _: &'static str,
        i: u32,
        _: &'static str,
        _: usize,
    ) -> Result<Compound<'a, 'b>, postcard::Error> {
        varint(&mut self.glue, i as u128);
        Ok(Compound { w: self, run: None })
    }

    fn serialize_map(self, len: Option<usize>) -> Result<Compound<'a, 'b>, postcard::Error> {
        let len = len.ok_or(postcard::Error::SerializeSeqLengthUnknown)?;
        varint(&mut self.glue, len as u128);
        Ok(Compound { w: self, run: None })
    }

    fn serialize_struct(
        self,
        _: &'static str,
        _: usize,
    ) -> Result<Compound<'a, 'b>, postcard::Error> {
        Ok(Compound { w: self, run: None })
    }

    fn serialize_struct_variant(
        self,
        _: &'static str,
        i: u32,
        _: &'static str,
        _: usize,
    ) -> Result<Compound<'a, 'b>, postcard::Error> {
        varint(&mut self.glue, i as u128);
        Ok(Compound { w: self, run: None })
    }

    fn is_human_readable(&self) -> bool {
        false
    }
}

impl ser::SerializeSeq for Compound<'_, '_> {
    type Ok = ();
    type Error = postcard::Error;
    fn serialize_element<T: Serialize + ?Sized>(&mut self, v: &T) -> Result<(), postcard::Error> {
        self.element(v)
    }
    fn end(self) -> Result<(), postcard::Error> {
        Compound::end(self)
    }
}

impl ser::SerializeTuple for Compound<'_, '_> {
    type Ok = ();
    type Error = postcard::Error;
    fn serialize_element<T: Serialize + ?Sized>(&mut self, v: &T) -> Result<(), postcard::Error> {
        self.element(v)
    }
    fn end(self) -> Result<(), postcard::Error> {
        Compound::end(self)
    }
}

impl ser::SerializeTupleStruct for Compound<'_, '_> {
    type Ok = ();
    type Error = postcard::Error;
    fn serialize_field<T: Serialize + ?Sized>(&mut self, v: &T) -> Result<(), postcard::Error> {
        self.element(v)
    }
    fn end(self) -> Result<(), postcard::Error> {
        Compound::end(self)
    }
}

impl ser::SerializeTupleVariant for Compound<'_, '_> {
    type Ok = ();
    type Error = postcard::Error;
    fn serialize_field<T: Serialize + ?Sized>(&mut self, v: &T) -> Result<(), postcard::Error> {
        self.element(v)
    }
    fn end(self) -> Result<(), postcard::Error> {
        Compound::end(self)
    }
}

impl ser::SerializeMap for Compound<'_, '_> {
    type Ok = ();
    type Error = postcard::Error;
    fn serialize_key<T: Serialize + ?Sized>(&mut self, v: &T) -> Result<(), postcard::Error> {
        self.element(v)
    }
    fn serialize_value<T: Serialize + ?Sized>(&mut self, v: &T) -> Result<(), postcard::Error> {
        self.element(v)
    }
    fn end(self) -> Result<(), postcard::Error> {
        Compound::end(self)
    }
}

impl ser::SerializeStruct for Compound<'_, '_> {
    type Ok = ();
    type Error = postcard::Error;
    fn serialize_field<T: Serialize + ?Sized>(
        &mut self,
        key: &'static str,
        v: &T,
    ) -> Result<(), postcard::Error> {
        self.w.path.push(key);
        let r = match self.run.is_none() && self.w.kept() {
            true => Ok(()),
            false => self.element(v),
        };
        self.w.path.pop();
        r
    }
    fn end(self) -> Result<(), postcard::Error> {
        Compound::end(self)
    }
}

impl ser::SerializeStructVariant for Compound<'_, '_> {
    type Ok = ();
    type Error = postcard::Error;
    fn serialize_field<T: Serialize + ?Sized>(
        &mut self,
        key: &'static str,
        v: &T,
    ) -> Result<(), postcard::Error> {
        self.w.path.push(key);
        let r = self.element(v);
        self.w.path.pop();
        r
    }
    fn end(self) -> Result<(), postcard::Error> {
        Compound::end(self)
    }
}
