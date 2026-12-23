use deep_shell::ui::*;

use super::{label, observed};
use crate::chrome::{sizes, Typed as _};
use crate::{chrome, copy};

pub(super) fn rules_page(now: u64, chrome: &chrome::Chrome) -> Div {
    let files = crate::rules::read(&crate::hub::root().join("wiki").join("rules.md"));
    let rules: Vec<&crate::rules::Rule> = files.iter().flat_map(|f| &f.rules).collect();
    let text_only = rules.iter().filter(|r| r.text_only()).count();
    if rules.is_empty() {
        return div()
            .children(crate::rows::hub_down_line(now, chrome))
            .child(
                label("rules-count", copy::text("views.rules_empty"))
                    .text_color(chrome.ink_secondary),
            );
    }
    let mut row: usize = 0;
    div()
        .flex()
        .flex_col()
        .children(crate::rows::hub_down_line(now, chrome))
        .child(
            label(
                "rules-count",
                copy::fill("views.rules_count", &[&rules.len(), &text_only]),
            )
            .text_color(chrome.ink_secondary),
        )
        .child(
            div()
                .id("rules-head")
                .typed(sizes().body)
                .h(sizes().body.line)
                .flex()
                .items_center()
                .gap(sizes().space(1))
                .pl(sizes().space(3))
                .mt(sizes().space(1))
                .text_color(chrome.ink_secondary)
                .font_weight(FontWeight::MEDIUM)
                .child(div().flex_1().min_w_0().child(copy::text("views.rule")))
                .child(div().w(relative(0.18)).child(copy::text("views.scope")))
                .child(
                    div()
                        .w(relative(0.2))
                        .child(copy::text("views.enforced_by")),
                )
                .child(
                    div()
                        .w(relative(0.1))
                        .text_right()
                        .child(copy::text("views.tokens_head")),
                ),
        )
        .children(files.iter().enumerate().map(|(f, file)| {
            div()
                .flex()
                .flex_col()
                .mt(sizes().space(1))
                .child(
                    label(
                        ("rules-file", f),
                        copy::fill("views.rules_file", &[&file.file, &file.tokens]),
                    )
                    .font_weight(FontWeight::MEDIUM),
                )
                .children(file.rules.iter().map(|rule| {
                    row += 1;
                    let mut said = copy::fill(
                        "views.rule_said",
                        &[&rule.text, &rule.scope, &rule.enforcer, &rule.tokens],
                    );
                    if rule.yours {
                        said = copy::fill("views.rule_typed_by_you", &[&said]);
                    }
                    if rule.held {
                        said = copy::fill("views.rule_held", &[&said]);
                    }
                    let sent = rule.sent_back_said();
                    if let Some(sent) = &sent {
                        said = copy::fill("views.rule_sent_back", &[&said, sent]);
                    }
                    observed(("rules-row", row))
                        .role(Role::Label)
                        .aria_label(said)
                        .typed(sizes().body)
                        .h(sizes().body.line)
                        .flex()
                        .items_center()
                        .gap(sizes().space(1))
                        .pl(sizes().space(3))
                        .child(
                            div()
                                .flex_1()
                                .min_w_0()
                                .truncate()
                                .child(rule.text.clone())
                                .children(crate::find::found(&rule.text, chrome)),
                        )
                        .child(
                            div()
                                .w(relative(0.18))
                                .truncate()
                                .text_color(chrome.ink_secondary)
                                .child(rule.scope.clone()),
                        )
                        .child(
                            div()
                                .w(relative(0.2))
                                .truncate()
                                .text_color(if rule.text_only() {
                                    chrome.ink_secondary
                                } else {
                                    chrome.ink_primary
                                })
                                .when(!rule.text_only(), |e| e.font_weight(FontWeight::MEDIUM))
                                .child(match sent {
                                    Some(sent) => format!("{} · {sent}", rule.enforcer),
                                    None => rule.enforcer.clone(),
                                }),
                        )
                        .child(
                            div()
                                .w(relative(0.1))
                                .text_right()
                                .text_color(chrome.ink_secondary)
                                .child(copy::fill("views.tokens", &[&rule.tokens])),
                        )
                }))
        }))
}
