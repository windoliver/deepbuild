use deep_canvas::interval::{self, Iv};
use deep_canvas::ops;

pub trait Num: Copy {
    fn of(x: f64) -> Self;
    fn plus(self, o: Self) -> Self;
    fn minus(self, o: Self) -> Self;
    fn times(self, o: Self) -> Self;
    fn over(self, o: Self) -> Self;
    fn sine(self) -> Self;
    fn cosine(self) -> Self;
}

impl Num for f64 {
    fn of(x: f64) -> f64 {
        x
    }
    fn plus(self, o: f64) -> f64 {
        self + o
    }
    fn minus(self, o: f64) -> f64 {
        self - o
    }
    fn times(self, o: f64) -> f64 {
        self * o
    }
    fn over(self, o: f64) -> f64 {
        self / o
    }
    fn sine(self) -> f64 {
        ops::sin(self)
    }
    fn cosine(self) -> f64 {
        ops::cos(self)
    }
}

impl Num for Iv {
    fn of(x: f64) -> Iv {
        Iv::point(x)
    }
    fn plus(self, o: Iv) -> Iv {
        self.add(o)
    }
    fn minus(self, o: Iv) -> Iv {
        self.sub(o)
    }
    fn times(self, o: Iv) -> Iv {
        self.mul(o)
    }
    fn over(self, o: Iv) -> Iv {
        self.div(o)
    }
    fn sine(self) -> Iv {
        interval::sin(self)
    }
    fn cosine(self) -> Iv {
        interval::cos(self)
    }
}

pub fn root(x: f64) -> f64 {
    ops::sqrt(x)
}

pub fn turn(y: f64, x: f64) -> f64 {
    ops::atan2(y, x)
}
