use super::geometry::{Pixels, Point};

const WHOLLY_INSIDE: f32 = 1e3;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Corner<P> {
    pub(crate) at: Point<P>,
    pub(crate) inside: f32,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Path<P> {
    pub(crate) triangles: Vec<Corner<P>>,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum FillRule {
    #[default]
    NonZero,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct FillOptions {
    pub fill_rule: FillRule,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PathStyle {
    Fill(FillOptions),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct EmptyPath;

impl std::fmt::Display for EmptyPath {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("the path encloses no area")
    }
}

impl std::error::Error for EmptyPath {}

#[derive(Default)]
pub struct PathBuilder {
    contour: Vec<Point<Pixels>>,
    triangles: Vec<Point<Pixels>>,
}

impl PathBuilder {
    pub fn fill() -> PathBuilder {
        PathBuilder::default()
    }

    pub fn with_style(self, _: PathStyle) -> PathBuilder {
        self
    }

    pub fn move_to(&mut self, to: Point<Pixels>) {
        self.close();
        self.contour.push(to);
    }

    pub fn line_to(&mut self, to: Point<Pixels>) {
        self.contour.push(to);
    }

    pub fn close(&mut self) {
        fan(&mut self.triangles, &self.contour);
        self.contour.clear();
    }

    pub fn build(mut self) -> Result<Path<Pixels>, EmptyPath> {
        self.close();
        Path::from_triangles(self.triangles)
    }
}

impl Path<Pixels> {
    pub(crate) fn from_triangles(triangles: Vec<Point<Pixels>>) -> Result<Path<Pixels>, EmptyPath> {
        let whole = |at| Corner {
            at,
            inside: WHOLLY_INSIDE,
        };
        Path::from_corners(triangles.into_iter().map(whole).collect())
    }

    pub(crate) fn from_corners(triangles: Vec<Corner<Pixels>>) -> Result<Path<Pixels>, EmptyPath> {
        if triangles.is_empty() {
            Err(EmptyPath)
        } else {
            Ok(Path { triangles })
        }
    }
}

pub(crate) fn fan(out: &mut Vec<Point<Pixels>>, corners: &[Point<Pixels>]) {
    if corners.len() < 3 {
        return;
    }
    let n = corners.len();
    let area: f32 = (0..n)
        .map(|i| {
            let (a, b) = (corners[i], corners[(i + 1) % n]);
            a.x.0 * b.y.0 - b.x.0 * a.y.0
        })
        .sum();
    if area == 0. || !area.is_finite() {
        return;
    }
    for k in 1..n - 1 {
        out.extend([corners[0], corners[k], corners[k + 1]]);
    }
}
