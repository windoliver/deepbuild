use std::cell::RefCell;
use std::collections::BTreeSet;

use gpui_shell::{HostArguments, HostError, HostResult, HostValue};
use serde_json::Value;

#[derive(Default)]
struct Signals {
    values: Vec<Value>,
    read_in_render: BTreeSet<usize>,
    written: BTreeSet<usize>,
    marks: bool,
}

thread_local! {
    static SIGNALS: RefCell<Signals> = RefCell::default();
}

pub(crate) fn made(args: &HostArguments) -> HostResult {
    let initial = args.get(0).map_or(Value::Null, crate::host_to_json);
    SIGNALS.with(|signals| {
        let mut signals = signals.borrow_mut();
        signals.values.push(initial);
        Ok(HostValue::Number((signals.values.len() - 1) as f64))
    })
}

fn number(args: &HostArguments) -> Result<usize, HostError> {
    usize::try_from(args.integer(0)?).map_err(|_| HostError::new("a signal's number is 0 or more"))
}

pub(crate) fn read(args: &HostArguments) -> HostResult {
    let at = number(args)?;
    let rendering = matches!(args.get(1), Some(HostValue::Bool(true)));
    SIGNALS.with(|signals| {
        let mut signals = signals.borrow_mut();
        let value = signals
            .values
            .get(at)
            .map(crate::json_to_host)
            .ok_or_else(|| HostError::new(format!("no signal {at}")))?;
        if rendering {
            signals.read_in_render.insert(at);
        }
        Ok(value)
    })
}

pub(crate) fn set(args: &HostArguments) -> HostResult {
    let value = args.get(1).map_or(Value::Null, crate::host_to_json);
    let at = number(args)?;
    if write(at, value).map_err(HostError::new)? {
        SIGNALS.with(|signals| signals.borrow_mut().written.insert(at));
    }
    Ok(HostValue::Null)
}

pub(crate) fn marked(_: &HostArguments) -> HostResult {
    Ok(HostValue::Bool(
        SIGNALS.with(|signals| signals.borrow().marks),
    ))
}

pub fn mark_texts() {
    SIGNALS.with(|signals| signals.borrow_mut().marks = true);
}

pub fn write(at: usize, value: Value) -> Result<bool, String> {
    SIGNALS.with(|signals| {
        let mut signals = signals.borrow_mut();
        let held = signals
            .values
            .get_mut(at)
            .ok_or_else(|| format!("no signal {at}"))?;
        if *held == value {
            return Ok(false);
        }
        *held = value;
        Ok(true)
    })
}

pub fn take_written() -> BTreeSet<usize> {
    SIGNALS.with(|signals| std::mem::take(&mut signals.borrow_mut().written))
}

pub fn read_in_render(at: usize) -> bool {
    SIGNALS.with(|signals| signals.borrow().read_in_render.contains(&at))
}

pub fn text(at: usize) -> Option<String> {
    SIGNALS.with(|signals| signals.borrow().values.get(at).map(shown))
}

fn shown(value: &Value) -> String {
    match value {
        Value::String(text) => text.clone(),
        Value::Number(number) => match number.as_f64() {
            Some(whole) if whole.fract() == 0.0 && whole.abs() < 1e21 => format!("{whole:.0}"),
            _ => number.to_string(),
        },
        other => other.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_write_of_the_held_value_is_no_write() {
        let made = made(&HostArguments::new([HostValue::Str("a".into())])).unwrap();
        let HostValue::Number(at) = made else {
            panic!("a signal's number is a number: {made:?}");
        };
        let at = at as usize;
        assert_eq!(write(at, Value::from("a")), Ok(false));
        assert_eq!(write(at, Value::from(2)), Ok(true));
        assert_eq!(text(at).as_deref(), Some("2"));
        assert!(!read_in_render(at));
        read(&HostArguments::new([
            HostValue::Number(at as f64),
            HostValue::Bool(true),
        ]))
        .unwrap();
        assert!(read_in_render(at));
        assert!(write(at + 1, Value::Null).is_err());
    }
}
