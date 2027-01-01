use std::sync::Arc;

use deep_canvas::ops;

use crate::mix::Place;

pub type Keys = Vec<(i64, f64, bool)>;
pub type Path = [Keys; 3];

pub fn at_keys(k: &[(i64, f64, bool)], t: i64) -> f64 {
    let i = k.partition_point(|x| x.0 <= t);
    match (i.checked_sub(1).map(|j| k[j]), k.get(i)) {
        (None, Some(b)) => b.1,
        (Some(a), Some(b)) if a.2 => {
            a.1 + (b.1 - a.1) * (t - a.0) as f64 / (b.0 - a.0).max(1) as f64
        }
        (Some(a), _) => a.1,
        (None, None) => 0.0,
    }
}

pub fn along(path: &Path, t: i64) -> [f64; 3] {
    [0, 1, 2].map(|k| at_keys(&path[k], t))
}

fn facing(yaw: &[(i64, f64, bool)], t: i64) -> [f64; 3] {
    let a = ops::rad(at_keys(yaw, t));
    [ops::sin(a), 0.0, ops::cos(a)]
}

pub fn right_of(fwd: [f64; 3]) -> [f64; 3] {
    let r = [-fwd[2], 0.0, fwd[0]];
    let rl = ops::sqrt(r[0] * r[0] + r[2] * r[2]);
    if rl > 0.0 {
        [r[0] / rl, 0.0, r[2] / rl]
    } else {
        [1.0, 0.0, 0.0]
    }
}

#[derive(Clone, Debug, PartialEq)]
pub enum Ear {
    Camera { at: [f64; 3], right: [f64; 3] },
    Item { path: Path, yaw: Keys, offset: f64 },
}

impl Ear {
    pub fn at(&self, t: i64) -> ([f64; 3], [f64; 3]) {
        match self {
            Ear::Camera { at, right } => (*at, *right),
            Ear::Item { path, yaw, offset } => {
                let p = along(path, t);
                ([p[0], p[1] + offset, p[2]], right_of(facing(yaw, t)))
            }
        }
    }
}

#[derive(Clone, Debug)]
pub struct Placing {
    pub path: Path,
    pub yaw: Option<Keys>,
    pub ear: Arc<Ear>,
}

impl Placing {
    pub fn at(&self, t: i64) -> Place {
        let (listener, right) = self.ear.at(t);
        Place {
            source: along(&self.path, t),
            forward: (self.yaw.as_ref()).map_or([0.0, 0.0, 1.0], |yaw| facing(yaw, t)),
            listener,
            right,
        }
    }

    pub fn place(self: &Arc<Self>) -> Arc<dyn Fn(i64) -> Place + Send + Sync> {
        let placing = self.clone();
        Arc::new(move |t| placing.at(t))
    }
}
