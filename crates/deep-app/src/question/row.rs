use super::visible;
use crate::copy;

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Row {
    Text(String),
    Option {
        index: usize,
        label: String,
        focused: bool,
    },
    Step {
        index: usize,
        label: String,
        on: bool,
    },
    Send,
    Undo,
    Call {
        ask: String,
        label: String,
        lines: Vec<String>,
        armed: bool,
    },
    SignIn,
    Fix,
    HandOn {
        index: usize,
        label: String,
    },
    Page(String),
    Fold {
        hidden: usize,
        label: String,
    },
    Lines {
        file: usize,
        label: String,
    },
}

impl Row {
    pub fn label(&self) -> &str {
        match self {
            Row::Text(text) | Row::Page(text) => text,
            Row::Option { label, .. }
            | Row::Step { label, .. }
            | Row::Call { label, .. }
            | Row::HandOn { label, .. }
            | Row::Fold { label, .. }
            | Row::Lines { label, .. } => label,
            Row::Send => copy::text("question.send"),
            Row::Undo => copy::text("question.undo"),
            Row::SignIn => copy::text("question.sign_in"),
            Row::Fix => copy::text("question.fix"),
        }
    }

    pub(super) fn marked(self) -> Row {
        match self {
            Row::Text(text) => Row::Text(visible(&text)),
            Row::Page(text) => Row::Page(visible(&text)),
            Row::Option {
                index,
                label,
                focused,
            } => Row::Option {
                index,
                label: visible(&label),
                focused,
            },
            Row::Step { index, label, on } => Row::Step {
                index,
                label: visible(&label),
                on,
            },
            Row::Call {
                ask,
                label,
                lines,
                armed,
            } => Row::Call {
                ask,
                label: visible(&label),
                lines: lines.iter().map(|line| visible(line)).collect(),
                armed,
            },
            Row::HandOn { index, label } => Row::HandOn {
                index,
                label: visible(&label),
            },
            row => row,
        }
    }
}
