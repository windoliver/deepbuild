use std::collections::BTreeMap;

pub type Pose = [f32; 7];

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Series {
    len: usize,
    changes: Vec<(usize, Pose)>,
}

impl Series {
    pub fn len(&self) -> usize {
        self.len
    }

    pub fn is_empty(&self) -> bool {
        self.len == 0
    }

    pub fn push(&mut self, pose: Pose) {
        let bits = |p: &Pose| p.map(f32::to_bits);
        if self
            .changes
            .last()
            .is_none_or(|(_, p)| bits(p) != bits(&pose))
        {
            self.changes.push((self.len, pose));
        }
        self.len += 1;
    }

    pub fn get(&self, k: usize) -> Option<&Pose> {
        if k >= self.len {
            return None;
        }
        let at = self.changes.partition_point(|(step, _)| *step <= k);
        self.changes.get(at.checked_sub(1)?).map(|(_, p)| p)
    }

    pub fn first(&self) -> Option<&Pose> {
        self.get(0)
    }

    pub fn iter(&self) -> impl Iterator<Item = &Pose> {
        let ends = self.changes.iter().skip(1).map(|(step, _)| *step);
        let ends = ends.chain(std::iter::once(self.len));
        let runs = self.changes.iter().zip(ends);
        runs.flat_map(|((step, pose), end)| std::iter::repeat_n(pose, end - step))
    }
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Poses {
    bodies: BTreeMap<String, Series>,
}

impl Poses {
    pub fn kept(ids: impl IntoIterator<Item = String>) -> Poses {
        let bodies = ids.into_iter().map(|id| (id, Series::default())).collect();
        Poses { bodies }
    }

    pub fn of(&self, body: &str) -> Option<&Series> {
        self.bodies.get(body)
    }

    pub fn series_mut(&mut self, body: &str) -> Option<&mut Series> {
        self.bodies.get_mut(body)
    }

    pub fn first(&self) -> Option<&str> {
        self.bodies.keys().next().map(String::as_str)
    }

    pub fn iter(&self) -> impl Iterator<Item = (&str, &Series)> {
        self.bodies.iter().map(|(id, s)| (id.as_str(), s))
    }
}

pub fn row(pos: &[f64; 3], rot: &[f64; 4]) -> Pose {
    let mut out = [0.0; 7];
    for (o, x) in out.iter_mut().zip(pos.iter().chain(rot)) {
        *o = *x as f32;
    }
    out
}

pub fn widened(pose: &Pose) -> ([f64; 3], [f64; 4]) {
    let x = pose.map(f64::from);
    ([x[0], x[1], x[2]], [x[3], x[4], x[5], x[6]])
}

pub fn packed(series: &Series) -> Vec<u8> {
    let mut out = Vec::with_capacity(28 * series.len());
    for x in series.iter().flatten() {
        out.extend_from_slice(&x.to_le_bytes());
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_series_answers_every_step_it_was_pushed_while_holding_only_its_changes() {
        let pose = |x: f32| [x, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0];
        let pushed = [1.0, 1.0, -0.0, 0.0, 0.0, f32::NAN, f32::NAN].map(pose);
        let mut series = Series::default();
        pushed.iter().for_each(|p| series.push(*p));
        let bits = |p: &Pose| p.map(f32::to_bits);
        let all: Vec<_> = series.iter().map(bits).collect();
        assert_eq!(all, pushed.iter().map(bits).collect::<Vec<_>>());
        let each: Vec<_> = (0..7).filter_map(|k| series.get(k)).map(bits).collect();
        assert_eq!(each, all);
        assert_eq!((series.changes.len(), series.get(7)), (4, None));
        assert_eq!(packed(&series).len(), 7 * 28);
    }
}
