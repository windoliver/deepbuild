mod fold;
mod page;
mod pdf;
mod svg;

pub use fold::{refold, Refolded};
pub use page::{page_of_pdf, page_of_png, page_of_svg, Pictured, Printed};
pub use pdf::sheets_of_pdf;
pub use svg::sheet_of_svg;

pub type P2 = [f64; 2];

pub const NEAR: f64 = 0.05;

#[derive(Clone, Debug, PartialEq)]
pub struct Mark {
    pub kind: String,
    pub points: Vec<P2>,
    pub closed: bool,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Sheet {
    pub size: P2,
    pub marks: Vec<Mark>,
    pub labels: Vec<(String, P2)>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Tab {
    pub area: Vec<P2>,
    pub to: String,
    pub line: [P2; 2],
}

#[derive(Clone, Debug, PartialEq)]
pub struct Piece {
    pub sheet: usize,
    pub name: String,
    pub outline: Vec<P2>,
    pub folds: Vec<(bool, [P2; 2])>,
    pub tabs: Vec<Tab>,
}

pub(crate) fn through(m: [f64; 6], [x, y]: P2) -> P2 {
    [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]
}

pub(crate) fn times(m: [f64; 6], n: [f64; 6]) -> [f64; 6] {
    [
        m[0] * n[0] + m[2] * n[1],
        m[1] * n[0] + m[3] * n[1],
        m[0] * n[2] + m[2] * n[3],
        m[1] * n[2] + m[3] * n[3],
        m[0] * n[4] + m[2] * n[5] + m[4],
        m[1] * n[4] + m[3] * n[5] + m[5],
    ]
}

fn to_side(p: P2, a: P2, b: P2) -> f64 {
    let (dx, dy) = (b[0] - a[0], b[1] - a[1]);
    let span = dx * dx + dy * dy;
    let t = if span == 0.0 {
        0.0
    } else {
        (((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / span).clamp(0.0, 1.0)
    };
    (p[0] - (a[0] + t * dx)).hypot(p[1] - (a[1] + t * dy))
}

pub(crate) fn to_edge(p: P2, polygon: &[P2]) -> f64 {
    (0..polygon.len())
        .map(|k| to_side(p, polygon[k], polygon[(k + 1) % polygon.len()]))
        .fold(f64::INFINITY, f64::min)
}

fn inside(p: P2, polygon: &[P2]) -> bool {
    let mut within = false;
    let mut j = polygon.len().wrapping_sub(1);
    for k in 0..polygon.len() {
        let (a, b) = (polygon[k], polygon[j]);
        if (a[1] > p[1]) != (b[1] > p[1])
            && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]
        {
            within = !within;
        }
        j = k;
    }
    within
}

pub(crate) fn within(p: P2, polygon: &[P2]) -> bool {
    inside(p, polygon) || to_edge(p, polygon) <= NEAR
}

pub fn pieces(sheet: &Sheet, number: usize) -> Result<Vec<Piece>, Vec<String>> {
    let mut problems = Vec::new();
    let mut out = Vec::new();
    for cut in sheet.marks.iter().filter(|m| m.kind == "cut") {
        if !cut.closed || cut.points.len() < 3 {
            problems.push(format!("sheet {number}: a cut line isn't a closed outline"));
            continue;
        }
        let mine = |points: &[P2]| points.iter().all(|p| within(*p, &cut.points));
        let labels: Vec<&(String, P2)> = sheet
            .labels
            .iter()
            .filter(|(_, at)| within(*at, &cut.points))
            .collect();
        let names: Vec<&str> = labels
            .iter()
            .filter(|(text, _)| !text.starts_with("glue "))
            .map(|(text, _)| text.as_str())
            .collect();
        let [name] = names.as_slice() else {
            problems.push(format!(
                "sheet {number}: a piece's outline holds {} name labels, not one",
                names.len()
            ));
            continue;
        };
        let mut tabs = Vec::new();
        for area in sheet
            .marks
            .iter()
            .filter(|m| m.kind == "glue" && mine(&m.points))
        {
            let said: Vec<&str> = labels
                .iter()
                .filter(|(text, at)| text.starts_with("glue ") && within(*at, &area.points))
                .map(|(text, _)| text.as_str())
                .collect();
            let words: Vec<&str> = said
                .first()
                .map(|s| s.split(' ').collect())
                .unwrap_or_default();
            let ends: Vec<f64> = words
                .iter()
                .skip(2)
                .filter_map(|w| w.parse().ok())
                .collect();
            match (said.len(), words.as_slice(), ends.as_slice()) {
                (1, [_, to, ..], [x1, y1, x2, y2]) if words.len() == 6 => tabs.push(Tab {
                    area: area.points.clone(),
                    to: (*to).to_string(),
                    line: [[*x1, *y1], [*x2, *y2]],
                }),
                _ => problems.push(format!(
                    "sheet {number}, piece {name}: a glue area carries {} glue labels that read `glue <to> <x1> <y1> <x2> <y2>`, not one",
                    said.len()
                )),
            }
        }
        out.push(Piece {
            sheet: number,
            name: (*name).to_string(),
            outline: cut.points.clone(),
            folds: sheet
                .marks
                .iter()
                .filter(|m| {
                    (m.kind == "valley" || m.kind == "mountain")
                        && m.points.len() == 2
                        && mine(&m.points)
                })
                .map(|m| (m.kind == "valley", [m.points[0], m.points[1]]))
                .collect(),
            tabs,
        });
    }
    if problems.is_empty() {
        Ok(out)
    } else {
        Err(problems)
    }
}
