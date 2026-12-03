// DeepBuild patch (windoliver/deepbuild#205): constant folding's transcendentals go through the pinned
// libm, so `sin(0.5)` folds to the same bits on every machine; num-traits' `Real` would call the
// platform's library under `std`. An `f16` computes in `f32` and rounds once, as half's own does.
use half::f16;

pub(super) trait Pinned: Sized {
    fn pin(self, f: fn(f32) -> f32, d: fn(f64) -> f64) -> Self;
    fn pin2(self, o: Self, f: fn(f32, f32) -> f32, d: fn(f64, f64) -> f64) -> Self;
}

impl Pinned for f64 {
    fn pin(self, _: fn(f32) -> f32, d: fn(f64) -> f64) -> Self {
        d(self)
    }
    fn pin2(self, o: Self, _: fn(f32, f32) -> f32, d: fn(f64, f64) -> f64) -> Self {
        d(self, o)
    }
}

impl Pinned for f32 {
    fn pin(self, f: fn(f32) -> f32, _: fn(f64) -> f64) -> Self {
        f(self)
    }
    fn pin2(self, o: Self, f: fn(f32, f32) -> f32, _: fn(f64, f64) -> f64) -> Self {
        f(self, o)
    }
}

impl Pinned for f16 {
    fn pin(self, f: fn(f32) -> f32, _: fn(f64) -> f64) -> Self {
        f16::from_f32(f(f32::from(self)))
    }
    fn pin2(self, o: Self, f: fn(f32, f32) -> f32, _: fn(f64, f64) -> f64) -> Self {
        f16::from_f32(f(f32::from(self), f32::from(o)))
    }
}
