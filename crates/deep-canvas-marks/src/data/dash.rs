use deep_canvas::document::elements_in;
use deep_canvas::ops;
use serde_json::Value;

use crate::scene::{refuse, Refused, MAX_DASHES};

pub(super) fn dash_of(v: Option<&Value>) -> Option<Vec<f64>> {
    let dash: Vec<f64> = elements_in(v).filter_map(Value::as_f64).collect();
    (dash.iter().sum::<f64>() > 0.0 && dash.iter().all(|v| *v >= 0.0)).then_some(dash)
}

pub(super) fn dashed(line: &[[f64; 2]], dash: &[f64], path: &str) -> Result<String, Refused> {
    let length: f64 = line
        .windows(2)
        .map(|w| ops::sqrt(ops::powi(w[1][0] - w[0][0], 2) + ops::powi(w[1][1] - w[0][1], 2)))
        .filter(|len| !len.is_nan())
        .sum();
    let periods = (length / dash.iter().sum::<f64>()).ceil().max(1.0);
    if periods * dash.len().div_ceil(2) as f64 > MAX_DASHES as f64 {
        return refuse("out_of_range", path);
    }
    let mut d = String::new();
    let (mut k, mut left, mut on) = (0, dash[0], true);
    for w in line.windows(2) {
        let (a, b) = (w[0], w[1]);
        let len = ops::sqrt(ops::powi(b[0] - a[0], 2) + ops::powi(b[1] - a[1], 2));
        let at = |f: f64| [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
        let mut done = 0.0;
        while done < len {
            let step = left.min(len - done);
            if on {
                let (p, q) = (at(done / len), at((done + step) / len));
                d.push_str(&format!("M {} {} L {} {} ", p[0], p[1], q[0], q[1]));
            }
            done += step;
            left -= step;
            if left <= 0.0 {
                k = (k + 1) % dash.len();
                left = dash[k];
                on = !on;
            }
        }
    }
    Ok(d.trim_end().to_string())
}
