use std::collections::{BTreeMap, VecDeque};

pub const NONE: i64 = -1;
const HEADER: usize = 28;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Header {
    pub step: i64,
    pub base_step: i64,
    pub acked_input_step: i64,
    pub delta_bytes: u32,
}

impl Header {
    pub fn baseline(&self) -> bool {
        self.base_step == NONE
    }

    pub fn read(frame: &[u8]) -> Option<Header> {
        let i = |at: usize| Some(i64::from_le_bytes(frame.get(at..at + 8)?.try_into().ok()?));
        Some(Header {
            step: i(0)?,
            base_step: i(8)?,
            acked_input_step: i(16)?,
            delta_bytes: u32::from_le_bytes(frame.get(24..HEADER)?.try_into().ok()?),
        })
    }
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct State {
    arrays: Vec<(String, u8, BTreeMap<u32, Vec<u8>>)>,
}

struct Reader<'a>(&'a [u8]);

impl<'a> Reader<'a> {
    fn take(&mut self, n: usize) -> Option<&'a [u8]> {
        let (a, rest) = self.0.split_at_checked(n)?;
        self.0 = rest;
        Some(a)
    }

    fn u16(&mut self) -> Option<usize> {
        Some(usize::from(u16::from_le_bytes(
            self.take(2)?.try_into().ok()?,
        )))
    }

    fn u32(&mut self) -> Option<u32> {
        Some(u32::from_le_bytes(self.take(4)?.try_into().ok()?))
    }

    fn path(&mut self) -> Option<(String, u8)> {
        let len = self.u16()?;
        let path = String::from_utf8(self.take(len)?.to_vec()).ok()?;
        Some((path, self.take(1)?[0]))
    }

    fn elements(&mut self, width: u8) -> Option<Vec<(u32, Vec<u8>)>> {
        (0..self.u32()?)
            .map(|_| Some((self.u32()?, self.take(8 * usize::from(width))?.to_vec())))
            .collect()
    }
}

fn put_path(out: &mut Vec<u8>, path: &str, width: u8) {
    out.extend((path.len() as u16).to_le_bytes());
    out.extend(path.as_bytes());
    out.push(width);
}

fn put_elements<'a>(
    out: &mut Vec<u8>,
    list: impl ExactSizeIterator<Item = (&'a u32, &'a Vec<u8>)>,
) {
    out.extend((list.len() as u32).to_le_bytes());
    for (i, v) in list {
        out.extend(i.to_le_bytes());
        out.extend(v);
    }
}

impl State {
    pub fn of_body(body: &[u8]) -> Option<State> {
        let mut r = Reader(body);
        let arrays = (0..r.u16()?)
            .map(|_| {
                let (path, width) = r.path()?;
                Some((path, width, r.elements(width)?.into_iter().collect()))
            })
            .collect::<Option<_>>()?;
        r.0.is_empty().then_some(State { arrays })
    }

    pub fn body(&self) -> Vec<u8> {
        let mut out = (self.arrays.len() as u16).to_le_bytes().to_vec();
        for (path, width, elements) in &self.arrays {
            put_path(&mut out, path, *width);
            put_elements(&mut out, elements.iter());
        }
        out
    }

    pub fn sent(&self) -> Vec<(String, Vec<usize>)> {
        self.arrays
            .iter()
            .map(|(p, _, e)| (p.clone(), e.keys().map(|i| *i as usize).collect()))
            .collect()
    }

    pub fn elements(&self) -> Vec<(String, usize, Vec<f64>)> {
        let number = |b: &[u8]| f64::from_le_bytes(b.try_into().unwrap_or_default());
        self.arrays
            .iter()
            .flat_map(|(p, _, e)| {
                e.iter()
                    .map(move |(i, v)| (p.clone(), *i as usize, v.chunks(8).map(number).collect()))
            })
            .collect()
    }

    pub fn delta(&self, base: &State) -> Vec<u8> {
        let mut out = Vec::new();
        let mut changed_arrays = 0u16;
        for (path, width, now) in &self.arrays {
            let then = base
                .arrays
                .iter()
                .find(|(p, _, _)| p == path)
                .map(|(_, _, e)| e);
            let changed: BTreeMap<&u32, &Vec<u8>> = now
                .iter()
                .filter(|(i, v)| then.and_then(|t| t.get(i)) != Some(v))
                .collect();
            let gone: Vec<&u32> = then
                .into_iter()
                .flatten()
                .map(|(i, _)| i)
                .filter(|i| !now.contains_key(i))
                .collect();
            if changed.is_empty() && gone.is_empty() {
                continue;
            }
            changed_arrays += 1;
            put_path(&mut out, path, *width);
            put_elements(&mut out, changed.into_iter());
            out.extend((gone.len() as u32).to_le_bytes());
            for i in gone {
                out.extend(i.to_le_bytes());
            }
        }
        [changed_arrays.to_le_bytes().to_vec(), out].concat()
    }

    pub fn apply(&self, delta: &[u8]) -> Option<State> {
        let mut next = self.clone();
        let mut r = Reader(delta);
        for _ in 0..r.u16()? {
            let (path, width) = r.path()?;
            let changed = r.elements(width)?;
            let gone: Vec<u32> = (0..r.u32()?).map(|_| r.u32()).collect::<Option<_>>()?;
            let at = match next.arrays.iter().position(|(p, _, _)| *p == path) {
                Some(at) => at,
                None => {
                    next.arrays.push((path, width, BTreeMap::new()));
                    next.arrays.len() - 1
                }
            };
            let elements = &mut next.arrays[at].2;
            elements.extend(changed);
            for i in gone {
                elements.remove(&i);
            }
        }
        r.0.is_empty().then_some(next)
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Taken {
    Applied { baseline: bool },
    Stale,
    Undecodable,
}

#[derive(Clone, Debug)]
pub struct Decoder {
    window: usize,
    held: VecDeque<(i64, State)>,
    pub applied: Option<i64>,
    pub acked_input_step: Option<i64>,
}

impl Decoder {
    pub fn new(window: usize) -> Decoder {
        Decoder {
            window,
            held: VecDeque::new(),
            applied: None,
            acked_input_step: None,
        }
    }

    pub fn held(&self) -> usize {
        self.held.len()
    }

    pub fn state(&self) -> Option<&State> {
        self.held.back().map(|(_, s)| s)
    }

    pub fn take(&mut self, frame: &[u8]) -> (Option<Header>, Taken) {
        let Some(h) = Header::read(frame) else {
            return (None, Taken::Undecodable);
        };
        if self.applied.is_some_and(|a| h.step <= a) {
            return (Some(h), Taken::Stale);
        }
        let state = match h.baseline() {
            true => State::of_body(payload(frame)),
            false => self
                .held
                .iter()
                .find(|(s, _)| *s == h.base_step)
                .and_then(|(_, base)| base.apply(payload(frame))),
        };
        let Some(state) = state else {
            return (Some(h), Taken::Undecodable);
        };
        self.held.push_back((h.step, state));
        while self.held.len() > self.window {
            self.held.pop_front();
        }
        self.applied = Some(h.step);
        self.acked_input_step = (h.acked_input_step != NONE).then_some(h.acked_input_step);
        (
            Some(h),
            Taken::Applied {
                baseline: h.baseline(),
            },
        )
    }
}

pub fn sent(frame: &[u8]) -> Option<Vec<(String, Vec<usize>)>> {
    let h = Header::read(frame)?;
    if h.baseline() {
        return Some(State::of_body(payload(frame))?.sent());
    }
    Some(State::default().apply(payload(frame))?.sent())
}

pub fn frame(header: Header, players: &[u8], payload: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(HEADER + 1 + players.len() + payload.len());
    out.extend(header.step.to_le_bytes());
    out.extend(header.base_step.to_le_bytes());
    out.extend(header.acked_input_step.to_le_bytes());
    out.extend((payload.len() as u32).to_le_bytes());
    out.push(players.len() as u8);
    out.extend(players);
    out.extend(payload);
    out
}

pub fn payload(frame: &[u8]) -> &[u8] {
    let n = frame.get(HEADER).map_or(0, |n| usize::from(*n));
    frame.get(HEADER + 1 + n..).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    type Elements<'a> = &'a [(u32, f64)];

    fn state(arrays: &[(&str, u8, Elements)]) -> State {
        State {
            arrays: arrays
                .iter()
                .map(|(p, w, e)| {
                    let elements = e
                        .iter()
                        .map(|(i, v)| {
                            (
                                *i,
                                [*v].repeat(usize::from(*w))
                                    .iter()
                                    .flat_map(|x| x.to_le_bytes())
                                    .collect(),
                            )
                        })
                        .collect();
                    (p.to_string(), *w, elements)
                })
                .collect(),
        }
    }

    #[test]
    fn a_delta_applied_to_its_base_gives_the_new_state_exactly() {
        let base = state(&[
            ("a.x", 1, &[(0, 1.0), (1, 2.0), (2, 3.0)]),
            ("a.pos", 3, &[(0, 0.0), (1, 5.0)]),
        ]);
        let now = state(&[
            ("a.x", 1, &[(0, 1.0), (1, 9.0), (3, 4.0)]),
            ("a.pos", 3, &[(0, 0.0), (1, 5.0)]),
        ]);
        let delta = now.delta(&base);
        assert_eq!(base.apply(&delta), Some(now.clone()));
        assert_eq!(State::of_body(&now.body()), Some(now));
    }

    #[test]
    fn an_unchanged_state_sends_only_the_array_count() {
        let s = state(&[("a.x", 1, &[(0, 1.0), (1, 2.0)])]);
        assert_eq!(s.delta(&s), vec![0, 0]);
    }

    #[test]
    fn a_frame_reads_back_its_header_and_payload() {
        let h = Header {
            step: 7,
            base_step: 4,
            acked_input_step: 6,
            delta_bytes: 3,
        };
        let f = frame(h, &[1, 2], &[9, 9, 9]);
        assert_eq!(Header::read(&f), Some(h));
        assert_eq!(payload(&f), &[9, 9, 9]);
    }
}
