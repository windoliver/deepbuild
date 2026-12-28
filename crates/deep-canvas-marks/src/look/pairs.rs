use super::{Refusal, Status};

pub fn status_pairs(status: &Status) -> Result<(), Refusal> {
    for theme in ["light", "dark"] {
        if let Some((pair, distance)) = status
            .nearest_pair(theme)
            .filter(|(_, d)| *d < status.min_distance)
        {
            return Err(Refusal::StatusPair {
                theme,
                pair,
                distance,
            });
        }
    }
    Ok(())
}
