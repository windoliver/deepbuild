use super::*;

pub(crate) fn series_read(r: &str, sources: &Sources) -> Option<Read> {
    let (src, series) = r.split_once('#')?;
    match sources.get(src)? {
        Read::Reading {
            each,
            max,
            shape: Shape::Series(_),
        } if !series.is_empty() => Some(Read::Reading {
            each: *each,
            max: *max,
            shape: Shape::Scalar,
        }),
        _ => None,
    }
}

pub(super) fn reading_max(r: &Read) -> u32 {
    match r {
        Read::Reading { max, .. } => *max,
        _ => 0,
    }
}
