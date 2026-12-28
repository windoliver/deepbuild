use serde_json::Value;

use crate::FLICKS;

pub const WITHIN: i64 = FLICKS / 50;

pub fn words(marks: &Value, say: &str) -> Option<Vec<(i64, i64)>> {
    let list = |key: &str| marks.get(key).and_then(Value::as_array);
    let (characters, starts, ends) = (list("characters")?, list("starts")?, list("ends")?);
    if marks.get("unit").and_then(Value::as_str) != Some("s")
        || characters.len() != starts.len()
        || starts.len() != ends.len()
    {
        return None;
    }
    let texts: Vec<&str> = characters
        .iter()
        .map(Value::as_str)
        .collect::<Option<_>>()?;
    if texts.concat() != say {
        return None;
    }
    let flicks = |v: &Value| {
        v.as_f64()
            .filter(|s| s.is_finite())
            .map(|s| (s * FLICKS as f64).round() as i64)
    };
    let mut out = Vec::new();
    let mut open: Option<(i64, i64)> = None;
    for ((text, start), end) in texts.iter().zip(starts).zip(ends) {
        if text.is_empty() {
            continue;
        }
        if text.chars().all(char::is_whitespace) {
            out.extend(open.take());
        } else {
            open = Some((
                open.map_or(flicks(start)?, |(first, _)| first),
                flicks(end)?,
            ));
        }
    }
    out.extend(open);
    Some(out)
}

pub fn first_apart(marks: &[(i64, i64)], aligned: &[(i64, i64)]) -> Option<(usize, i64)> {
    marks
        .iter()
        .zip(aligned)
        .enumerate()
        .find_map(|(k, (mark, word))| {
            let apart = (mark.0 - word.0).abs();
            (apart > WITHIN).then_some((k, apart))
        })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn marks(say: &str, per_character: f64) -> Value {
        let characters: Vec<String> = say.chars().map(String::from).collect();
        let starts: Vec<f64> = (0..characters.len())
            .map(|k| k as f64 * per_character)
            .collect();
        let ends: Vec<f64> = starts.iter().map(|s| s + per_character).collect();
        json!({"unit": "s", "characters": characters, "starts": starts, "ends": ends})
    }

    #[test]
    fn a_word_runs_from_its_first_characters_start_to_its_last_characters_end_in_flicks() {
        let found = words(&marks("the  fox", 0.1), "the  fox").unwrap();
        let at = |s: f64| (s * FLICKS as f64).round() as i64;
        assert_eq!(found, [(at(0.0), at(0.3)), (at(0.5), at(0.8))]);
    }

    #[test]
    fn marks_that_spell_another_line_or_come_in_another_unit_time_nothing() {
        assert_eq!(words(&marks("the fox", 0.1), "the dog"), None);
        let mut ms = marks("the fox", 0.1);
        ms["unit"] = json!("ms");
        assert_eq!(words(&ms, "the fox"), None);
        let mut short = marks("the fox", 0.1);
        short["ends"].as_array_mut().unwrap().pop();
        assert_eq!(words(&short, "the fox"), None);
    }

    #[test]
    fn a_word_20_ms_from_the_aligners_is_within_and_one_flick_more_is_apart() {
        let aligned = [(0, 100), (FLICKS, FLICKS + 100)];
        assert_eq!(
            first_apart(&[(WITHIN, 100), (FLICKS - WITHIN, FLICKS)], &aligned),
            None
        );
        assert_eq!(
            first_apart(&[(0, 100), (FLICKS + WITHIN + 1, FLICKS + 200)], &aligned),
            Some((1, WITHIN + 1))
        );
    }
}
