use super::*;
use crate::rows::{bound_panel, bound_values};
use crate::{bound, text};

impl Shipped {
    pub(super) fn session_page(
        &mut self,
        page: Stateful<Div>,
        record: &Record,
        now: u64,
        chrome: &'static chrome::Chrome,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Stateful<Div> {
        let (session, task, state) = first(record);
        let mine = record
            .open
            .iter()
            .filter(|(_, of, ..)| *of == session)
            .count();
        let minute = now - now % 60_000;
        let hours: Vec<f64> = record
            .deadlines
            .iter()
            .map(|deadline| (*deadline as f64 - minute as f64) / 3_600_000.0)
            .collect();
        if !hours.is_empty() {
            states::changes_after(minute + 60_000 - now);
        }
        let planted = crate::plain::planted("readout-counts-asks");
        let (caption, counted) = if planted {
            ("Hours to each deadline", mine) // copy-exception: planted wrong program
        } else {
            (copy::text("views.asks_with_a_deadline"), hours.len())
        };
        let caption = text::body(caption);
        let readout = text::Label {
            bound: true,
            ..text::body(counted.to_string())
        };
        let line_name = copy::fill(
            "views.hours_to_each_deadline",
            &[&hours
                .iter()
                .map(|h| copy::fill("views.hours", &[&format!("{h:.0}")]))
                .collect::<Vec<_>>()
                .join(", ")],
        );
        let beside = format!("{}: {} points", caption.text, hours.len()); // copy-exception: planted wrong program
        let terminal = self.terminal.as_ref().filter(|tab| tab.session == session);
        let details = crate::lines::drawn(&record.details, chrome.focus);
        if crate::plain::planted("find-matches-chrome") {
            crate::find::here(&task);
            crate::find::here(&state.text(now));
        }
        let tab = (!session.is_empty()).then(|| {
            let session = session.clone();
            control(
                "session-terminal",
                Control::Plain,
                copy::text("views.terminal"),
                chrome,
            )
            .self_start()
            .on_click(cx.listener(move |this, _, window, cx| {
                this.toggle_terminal(session.clone(), window, cx)
            }))
        });
        let grid = terminal.map(|tab| {
            div()
                .id("session-terminal-keys")
                .key_context("Terminal")
                .track_focus(&tab.focus)
                .relative()
                .on_mouse_down(
                    MouseButton::Left,
                    cx.listener(|this, e: &MouseDownEvent, _, cx| {
                        this.grid_pointer("down", e.position, e.click_count, cx)
                    }),
                )
                .on_mouse_move(cx.listener(|this, e: &MouseMoveEvent, _, cx| {
                    this.grid_pointer("move", e.position, 0, cx)
                }))
                .on_mouse_up(
                    MouseButton::Left,
                    cx.listener(|this, e: &MouseUpEvent, _, cx| {
                        this.grid_pointer("up", e.position, 0, cx)
                    }),
                )
                .child(terminal::terminal_view(tab, chrome))
                .child(crate::select::grid_selection(&tab.outline, chrome.focus))
                .children(crate::find::grid(tab.screen.as_ref(), chrome.focus))
        });
        let figure = CANVAS
            .with(|canvas| canvas.borrow().clone())
            .filter(|panel| panel.read(cx).shows(&session));
        if let Some(panel) = &figure {
            panel.update(cx, |panel, _| panel.show_session(&session).find());
        }
        let chart = terminal.is_none() && figure.is_none() && !hours.is_empty();
        let short = &session[..session.len().min(8)];
        let untitled = task == copy::fill("states.untitled", &[&short]);
        let named = if untitled {
            copy::fill("views.session_named", &[&short])
        } else {
            copy::fill("views.session_named", &[&task])
        };
        let shown = if crate::plain::planted("title-draws-id") {
            short.to_owned()
        } else if untitled {
            copy::text("views.untitled_task").to_owned()
        } else {
            task.clone()
        };
        let fourth = crate::plain::planted("fourth-text-size");
        type Read = (
            Vec<String>,
            Vec<String>,
            Option<[String; 3]>,
            Option<crate::list::Doing>,
            Option<String>,
        );
        let unseen: Vec<String> =
            crate::record::with_view(|view| view.table().unseen(&session).to_vec())
                .unwrap_or_default()
                .into_iter()
                .filter(|_| !crate::plain::planted("unseen-reads-as-card"))
                .map(|question| {
                    copy::fill("views.call_unseen", &[&crate::question::visible(&question)])
                })
                .collect();
        let (problem, readings, listed, doing, flagged): Read = crate::record::with_view(|view| {
            let table = view.table();
            let problem = crate::plain::problem(&table, &session)
                .map(|(happened, next)| vec![happened, next])
                .unwrap_or_default();
            let row = table.row_of(&format!("session:{session}"));
            let listed = row.map(|row| {
                ["word", "entry", "why"].map(|key| row[key].as_str().unwrap_or_default().to_owned())
            });
            let doing = row.and_then(|row| crate::list::doing_of(view, row, &session, now));
            let flagged = row.and_then(|row| {
                let flag = &row["flag"];
                let code = flag["code"].as_str()?;
                let fix = flag["fix"].as_str().filter(|fix| !fix.is_empty());
                Some(format!(
                    "{code}: {}{}",
                    flag["text"].as_str().unwrap_or_default(),
                    fix.map(|fix| format!(". {fix}")).unwrap_or_default()
                ))
            });
            (
                problem,
                unsaid(table.readings(&session), listed.as_ref()),
                listed,
                doing,
                flagged,
            )
        })
        .unwrap_or_default();
        let said = |name: &str, word: String| match name {
            "" => word,
            name => format!("{name} · {word}"),
        };
        let reading = |name: &str| match &listed {
            Some([word, entry, _]) => (
                states::entry_of(entry),
                said(name, states::shown(word).to_string()),
            ),
            None => (state.entry(), said(name, state.text(now))),
        };
        let reads = |id: &'static str, name: &str| {
            let (entry, text) = reading(name);
            marked(id, entry, text, chrome.dark)
        };
        let card = Some(shown.clone())
            .filter(|shown| *shown != task)
            .into_iter()
            .chain(unseen)
            .collect::<Vec<_>>()
            .join(" · ");
        let card = match card.as_str() {
            "" => {
                let (entry, text) = reading("");
                crate::rows::named("return-card", entry, &text)
            }
            card => reads("return-card", card),
        };
        let why = listed
            .as_ref()
            .filter(|[_, _, why]| !why.is_empty())
            .map(|[word, _, why]| format!("{}: {}", states::shown(word), copy::hub(why)));
        let content = div()
            .flex()
            .flex_col()
            .flex_none()
            .flex_grow(1.)
            .when(session.is_empty(), |content| content.invisible())
            .children(crate::rows::hub_down_line(now, chrome));
        let field = self
            .renaming
            .as_ref()
            .filter(|renaming| renaming.session == session)
            .map(|renaming| renaming.input.clone());
        let heading = page_title(
            match field {
                Some(input) => observed("session-title")
                    .role(Role::TextInput)
                    .aria_label(named)
                    .aria_value(input.read(cx).value())
                    .h(sizes().title.line + sizes().space(2))
                    .child(deep_shell::ui::input::Input::new(&input)),
                None => title("session-title", shown.clone())
                    .aria_label(named)
                    .when(fourth, |title| title.text_size(px(17.))), // size-literal-exception: #1458's planted wrong program, in an env-plants build only; review 2027-04-30
            },
            chrome,
        )
        .when(session.is_empty(), |heading| heading.invisible())
        .children(crate::icons::planted_18(chrome.ink_secondary));
        let content = content
            .children(doing.map(|doing| whole("session-doing", doing.line(now))))
            .children(why.map(|line| {
                whole("session-why", crate::question::visible(&line))
                    .text_color(chrome.ink_secondary)
            }))
            .children(flagged.map(|line| {
                whole("session-flag", crate::question::visible(&line))
                    .text_color(chrome.ink_secondary)
            }))
            .children(problem.into_iter().enumerate().map(|(n, line)| {
                whole(("session-problem", n), line).text_color(chrome.ink_secondary)
            }))
            .children(readings.into_iter().enumerate().map(|(n, reading)| {
                whole(("session-reading", n), reading)
                    .typed(sizes().small)
                    .text_color(chrome.ink_secondary)
            }))
            .children(details)
            .child(reads("line-status", &task))
            .children(placed("line"))
            .child(div().flex().flex_col().child(card).children(bound_values(
                bound::Surface::Card,
                chrome,
                false,
            )))
            .children(tab)
            .children(grid)
            .children(figure.map(|panel| div().flex_1().min_h_0().w_full().child(panel)))
            .when(chart, |page| {
                let name = format!("{} {}", caption.text, readout.text);
                page.child(
                    observed("session-chart")
                        .role(Role::Label)
                        .aria_label(name)
                        .w_full()
                        .flex_none()
                        .flex()
                        .flex_col()
                        .child(
                            div()
                                .flex()
                                .justify_between()
                                .px(sizes().space(1))
                                .py(sizes().space(0))
                                .child(text::label(
                                    "session-caption",
                                    caption,
                                    chrome.ink_secondary,
                                    None,
                                ))
                                .child(text::label(
                                    "session-readout",
                                    readout,
                                    chrome.ink_primary,
                                    Some("9999"),
                                )),
                        )
                        .child(
                            observed("session-line-figure")
                                .role(Role::Image)
                                .aria_label(line_name)
                                .h(sizes().placed)
                                .flex_none()
                                .w_full()
                                .child(
                                    canvas::line("session-line", hours, chrome.session_line)
                                        .size_full(),
                                ),
                        ),
                )
                .when(cfg!(feature = "plant-chart-label-beside"), |page| {
                    page.child(label("session-line-label", beside))
                })
            })
            .children(bound_panel(chrome));
        page.child(in_lane(
            Some(format!("session:{session}").into()),
            Some(crate::find::titled(heading, chrome, window, cx)),
            content,
            true,
        ))
    }
}

pub(crate) fn leaves_canvas(cx: &mut App) {
    let session = crate::open::opened_session(cx);
    if let Some(panel) = CANVAS.with(|canvas| canvas.borrow().clone()) {
        panel.update(cx, |panel, cx| panel.opens(session.as_deref(), cx));
    }
}

fn unsaid(readings: &[String], listed: Option<&[String; 3]>) -> Vec<String> {
    let why = listed.map_or("", |[_, _, why]| why.as_str());
    let unsaid = readings.iter().filter(|reading| !why.contains(*reading));
    unsaid.cloned().collect()
}

#[cfg(test)]
mod tests {
    use super::unsaid;

    #[test]
    fn a_reading_the_state_line_already_gives_as_its_reason_is_not_written_twice() {
        let [idle, waiting] = ["at its prompt", "Waiting on its monitor"].map(str::to_owned);
        let readings = [idle.clone(), waiting.clone()];
        let listed = |why: &str| ["working", "running", why].map(str::to_owned);
        for why in [waiting.clone(), format!("{waiting} · 2 replies unread")] {
            assert_eq!(unsaid(&readings, Some(&listed(&why))), [idle.as_str()]);
        }
        assert_eq!(unsaid(&readings, Some(&listed(""))), readings);
        assert_eq!(unsaid(&readings, None), readings);
    }
}
