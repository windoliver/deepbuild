pub(crate) const F: i64 = 705_600_000;

pub(crate) fn flicks(seconds: f64) -> i64 {
    let x = seconds * F as f64;
    let r = x as i64;
    if x - r as f64 >= 0.5 {
        r + 1
    } else {
        r
    }
}
