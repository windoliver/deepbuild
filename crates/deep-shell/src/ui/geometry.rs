use std::ops::{Add, AddAssign, Div, Mul, Neg, Sub, SubAssign};

#[derive(Clone, Copy, Debug, Default, PartialEq, PartialOrd)]
pub struct Pixels(pub f32);

pub const fn px(pixels: f32) -> Pixels {
    Pixels(pixels)
}

impl Pixels {
    pub const ZERO: Pixels = Pixels(0.);
    pub const MAX: Pixels = Pixels(f32::MAX);

    pub fn as_f32(self) -> f32 {
        self.0
    }

    pub fn floor(self) -> Pixels {
        Pixels(self.0.floor())
    }

    pub fn ceil(self) -> Pixels {
        Pixels(self.0.ceil())
    }

    pub fn round(self) -> Pixels {
        Pixels(self.0.round())
    }

    pub fn abs(self) -> Pixels {
        Pixels(self.0.abs())
    }

    pub fn max(self, other: Pixels) -> Pixels {
        Pixels(self.0.max(other.0))
    }

    pub fn min(self, other: Pixels) -> Pixels {
        Pixels(self.0.min(other.0))
    }

    pub fn clamp(self, low: Pixels, high: Pixels) -> Pixels {
        Pixels(self.0.clamp(low.0, high.0))
    }

    pub fn scale(self, factor: f32) -> ScaledPixels {
        ScaledPixels(self.0 * factor)
    }

    pub(crate) fn on_device_pixels(self, factor: f32) -> Pixels {
        Pixels((self.0 * factor).round() / factor)
    }
}

impl From<Pixels> for f32 {
    fn from(p: Pixels) -> f32 {
        p.0
    }
}

impl From<f32> for Pixels {
    fn from(v: f32) -> Pixels {
        Pixels(v)
    }
}

macro_rules! arithmetic {
    ($t:ident) => {
        impl Add for $t {
            type Output = $t;
            fn add(self, o: $t) -> $t {
                $t(self.0 + o.0)
            }
        }
        impl Sub for $t {
            type Output = $t;
            fn sub(self, o: $t) -> $t {
                $t(self.0 - o.0)
            }
        }
        impl AddAssign for $t {
            fn add_assign(&mut self, o: $t) {
                self.0 += o.0;
            }
        }
        impl SubAssign for $t {
            fn sub_assign(&mut self, o: $t) {
                self.0 -= o.0;
            }
        }
        impl Neg for $t {
            type Output = $t;
            fn neg(self) -> $t {
                $t(-self.0)
            }
        }
        impl Mul<f32> for $t {
            type Output = $t;
            fn mul(self, k: f32) -> $t {
                $t(self.0 * k)
            }
        }
        impl Mul<$t> for f32 {
            type Output = $t;
            fn mul(self, p: $t) -> $t {
                $t(self * p.0)
            }
        }
        impl Div<f32> for $t {
            type Output = $t;
            fn div(self, k: f32) -> $t {
                $t(self.0 / k)
            }
        }
        impl Div for $t {
            type Output = f32;
            fn div(self, o: $t) -> f32 {
                self.0 / o.0
            }
        }
    };
}

arithmetic!(Pixels);

#[derive(Clone, Copy, Debug, Default, PartialEq, PartialOrd)]
pub struct ScaledPixels(pub f32);

arithmetic!(ScaledPixels);

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct DevicePixels(pub i32);

impl From<i32> for DevicePixels {
    fn from(v: i32) -> DevicePixels {
        DevicePixels(v)
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, PartialOrd)]
pub struct Rems(pub f32);

pub fn rems(value: f32) -> Rems {
    Rems(value)
}

impl Rems {
    pub fn to_pixels(self, rem_size: Pixels) -> Pixels {
        Pixels(self.0 * rem_size.0)
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum AbsoluteLength {
    Pixels(Pixels),
    Rems(Rems),
}

impl AbsoluteLength {
    pub fn to_pixels(self, rem_size: Pixels) -> Pixels {
        match self {
            AbsoluteLength::Pixels(p) => p,
            AbsoluteLength::Rems(r) => r.to_pixels(rem_size),
        }
    }
}

impl Default for AbsoluteLength {
    fn default() -> Self {
        AbsoluteLength::Pixels(Pixels::ZERO)
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum DefiniteLength {
    Absolute(AbsoluteLength),
    Fraction(f32),
}

impl DefiniteLength {
    pub fn to_pixels(self, base: Pixels, rem_size: Pixels) -> Pixels {
        match self {
            DefiniteLength::Absolute(a) => a.to_pixels(rem_size),
            DefiniteLength::Fraction(f) => base * f,
        }
    }
}

impl Default for DefiniteLength {
    fn default() -> Self {
        DefiniteLength::Absolute(AbsoluteLength::default())
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub enum Length {
    Definite(DefiniteLength),
    #[default]
    Auto,
}

pub fn relative(fraction: f32) -> DefiniteLength {
    DefiniteLength::Fraction(fraction)
}

pub fn auto() -> Length {
    Length::Auto
}

impl From<Pixels> for AbsoluteLength {
    fn from(p: Pixels) -> Self {
        AbsoluteLength::Pixels(p)
    }
}

impl From<Rems> for AbsoluteLength {
    fn from(r: Rems) -> Self {
        AbsoluteLength::Rems(r)
    }
}

impl<T: Into<AbsoluteLength>> From<T> for DefiniteLength {
    fn from(v: T) -> Self {
        DefiniteLength::Absolute(v.into())
    }
}

impl From<Pixels> for Length {
    fn from(p: Pixels) -> Self {
        Length::Definite(p.into())
    }
}

impl From<Rems> for Length {
    fn from(r: Rems) -> Self {
        Length::Definite(r.into())
    }
}

impl From<DefiniteLength> for Length {
    fn from(d: DefiniteLength) -> Self {
        Length::Definite(d)
    }
}

impl From<AbsoluteLength> for Length {
    fn from(a: AbsoluteLength) -> Self {
        Length::Definite(DefiniteLength::Absolute(a))
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash)]
pub struct Point<T> {
    pub x: T,
    pub y: T,
}

pub fn point<T>(x: T, y: T) -> Point<T> {
    Point { x, y }
}

impl<T> Point<T> {
    pub fn new(x: T, y: T) -> Self {
        Point { x, y }
    }

    pub fn map<U>(self, f: impl Fn(T) -> U) -> Point<U> {
        Point {
            x: f(self.x),
            y: f(self.y),
        }
    }
}

impl<T: Add<Output = T>> Add for Point<T> {
    type Output = Point<T>;
    fn add(self, o: Point<T>) -> Point<T> {
        Point {
            x: self.x + o.x,
            y: self.y + o.y,
        }
    }
}

impl<T: Sub<Output = T>> Sub for Point<T> {
    type Output = Point<T>;
    fn sub(self, o: Point<T>) -> Point<T> {
        Point {
            x: self.x - o.x,
            y: self.y - o.y,
        }
    }
}

impl Point<Pixels> {
    pub fn scale(&self, factor: f32) -> Point<ScaledPixels> {
        Point {
            x: self.x.scale(factor),
            y: self.y.scale(factor),
        }
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash)]
pub struct Size<T> {
    pub width: T,
    pub height: T,
}

pub fn size<T>(width: T, height: T) -> Size<T> {
    Size { width, height }
}

impl<T> Size<T> {
    pub fn new(width: T, height: T) -> Self {
        Size { width, height }
    }

    pub fn map<U>(self, f: impl Fn(T) -> U) -> Size<U> {
        Size {
            width: f(self.width),
            height: f(self.height),
        }
    }
}

impl Size<Pixels> {
    pub fn full() -> Size<DefiniteLength> {
        Size {
            width: relative(1.),
            height: relative(1.),
        }
    }

    pub fn scale(&self, factor: f32) -> Size<ScaledPixels> {
        Size {
            width: self.width.scale(factor),
            height: self.height.scale(factor),
        }
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash)]
pub struct Bounds<T> {
    pub origin: Point<T>,
    pub size: Size<T>,
}

pub fn bounds<T>(origin: Point<T>, size: Size<T>) -> Bounds<T> {
    Bounds { origin, size }
}

impl<T> Bounds<T>
where
    T: Copy + Add<Output = T> + Sub<Output = T> + PartialOrd + Default,
{
    pub fn new(origin: Point<T>, size: Size<T>) -> Self {
        Bounds { origin, size }
    }

    pub fn from_corners(top_left: Point<T>, bottom_right: Point<T>) -> Self {
        Bounds {
            origin: top_left,
            size: Size {
                width: bottom_right.x - top_left.x,
                height: bottom_right.y - top_left.y,
            },
        }
    }

    pub fn left(&self) -> T {
        self.origin.x
    }

    pub fn top(&self) -> T {
        self.origin.y
    }

    pub fn right(&self) -> T {
        self.origin.x + self.size.width
    }

    pub fn bottom(&self) -> T {
        self.origin.y + self.size.height
    }

    pub fn top_left(&self) -> Point<T> {
        self.origin
    }

    pub fn top_right(&self) -> Point<T> {
        point(self.right(), self.top())
    }

    pub fn bottom_left(&self) -> Point<T> {
        point(self.left(), self.bottom())
    }

    pub fn bottom_right(&self) -> Point<T> {
        point(self.right(), self.bottom())
    }

    pub fn contains(&self, p: &Point<T>) -> bool {
        p.x >= self.left() && p.x < self.right() && p.y >= self.top() && p.y < self.bottom()
    }

    pub fn intersects(&self, o: &Bounds<T>) -> bool {
        self.left() < o.right()
            && o.left() < self.right()
            && self.top() < o.bottom()
            && o.top() < self.bottom()
    }

    pub fn intersect(&self, o: &Bounds<T>) -> Bounds<T> {
        let l = if self.left() > o.left() {
            self.left()
        } else {
            o.left()
        };
        let t = if self.top() > o.top() {
            self.top()
        } else {
            o.top()
        };
        let r = if self.right() < o.right() {
            self.right()
        } else {
            o.right()
        };
        let b = if self.bottom() < o.bottom() {
            self.bottom()
        } else {
            o.bottom()
        };
        let zero = T::default();
        Bounds {
            origin: point(l, t),
            size: Size {
                width: if r > l { r - l } else { zero },
                height: if b > t { b - t } else { zero },
            },
        }
    }

    pub fn union(&self, o: &Bounds<T>) -> Bounds<T> {
        let l = if self.left() < o.left() {
            self.left()
        } else {
            o.left()
        };
        let t = if self.top() < o.top() {
            self.top()
        } else {
            o.top()
        };
        let r = if self.right() > o.right() {
            self.right()
        } else {
            o.right()
        };
        let b = if self.bottom() > o.bottom() {
            self.bottom()
        } else {
            o.bottom()
        };
        Bounds::from_corners(point(l, t), point(r, b))
    }

    pub fn is_empty(&self) -> bool {
        !(self.size.width > T::default() && self.size.height > T::default())
    }

    pub fn covers(&self, o: &Bounds<T>) -> bool {
        self.left() <= o.left()
            && self.top() <= o.top()
            && self.right() >= o.right()
            && self.bottom() >= o.bottom()
    }
}

impl Bounds<Pixels> {
    pub fn center(&self) -> Point<Pixels> {
        point(
            self.origin.x + self.size.width / 2.,
            self.origin.y + self.size.height / 2.,
        )
    }

    pub fn centered_at(center: Point<Pixels>, size: Size<Pixels>) -> Self {
        Bounds {
            origin: point(center.x - size.width / 2., center.y - size.height / 2.),
            size,
        }
    }

    pub fn dilate(&self, amount: Pixels) -> Self {
        Bounds {
            origin: point(self.origin.x - amount, self.origin.y - amount),
            size: size(
                self.size.width + amount * 2.,
                self.size.height + amount * 2.,
            ),
        }
    }

    pub fn inset(&self, amount: Pixels) -> Self {
        self.dilate(-amount)
    }

    pub fn scale(&self, factor: f32) -> Bounds<ScaledPixels> {
        Bounds {
            origin: self.origin.scale(factor),
            size: self.size.scale(factor),
        }
    }

    pub fn to_device(&self, factor: f32) -> Bounds<DevicePixels> {
        let l = (self.left().0 * factor).floor() as i32;
        let t = (self.top().0 * factor).floor() as i32;
        let r = (self.right().0 * factor).ceil() as i32;
        let b = (self.bottom().0 * factor).ceil() as i32;
        Bounds::from_corners(
            point(DevicePixels(l), DevicePixels(t)),
            point(DevicePixels(r), DevicePixels(b)),
        )
    }
}

impl Add for DevicePixels {
    type Output = DevicePixels;
    fn add(self, o: DevicePixels) -> DevicePixels {
        DevicePixels(self.0 + o.0)
    }
}

impl Sub for DevicePixels {
    type Output = DevicePixels;
    fn sub(self, o: DevicePixels) -> DevicePixels {
        DevicePixels(self.0 - o.0)
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Edges<T> {
    pub top: T,
    pub right: T,
    pub bottom: T,
    pub left: T,
}

impl<T: Copy> Edges<T> {
    pub fn all(v: T) -> Self {
        Edges {
            top: v,
            right: v,
            bottom: v,
            left: v,
        }
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Corners<T> {
    pub top_left: T,
    pub top_right: T,
    pub bottom_right: T,
    pub bottom_left: T,
}

impl<T: Copy> Corners<T> {
    pub fn all(v: T) -> Self {
        Corners {
            top_left: v,
            top_right: v,
            bottom_right: v,
            bottom_left: v,
        }
    }
}
