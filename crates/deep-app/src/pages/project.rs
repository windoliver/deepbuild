use super::*;

pub(super) fn project_page(
    page: Stateful<Div>,
    now: u64,
    chrome: &'static chrome::Chrome,
    window: &mut Window,
    cx: &mut Context<Shipped>,
) -> Stateful<Div> {
    let read = crate::record::read_yet();
    let reading = crate::list::read_now(now);
    let none = (Vec::new(), Vec::new());
    let (asks, sessions) = if read {
        (&reading.0, &reading.1)
    } else {
        (&none.0, &none.1)
    };
    let address = crate::open::current(cx).filter(|a| a.place == crate::address::Place::Project);
    let project = address.as_ref().map(|a| {
        sessions
            .iter()
            .find(|s| crate::list::project_id(s.project.as_deref()) == a.id)
            .map_or_else(
                || (a.id != crate::list::project_id(None)).then(|| a.id.clone()),
                |s| s.project.clone(),
            )
            .unwrap_or_else(|| copy::text(crate::list::NO_PROJECT).to_owned())
    });
    let empty = empty_now();
    if project.is_none() && FOCUS_BOX.with(Cell::get) {
        if let Some(keys) = crate::words::keys() {
            FOCUS_BOX.with(|f| f.set(false));
            window.focus(&keys, cx);
        }
    }
    let line = match empty {
        crate::empties::Empty::Nothing if crate::list::waiting(asks) > 0 => {
            label("home-needs-you", asks_need_you(crate::list::waiting(asks))).into_any_element()
        }
        _ => {
            let nothing = asks_need_you(0);
            empty_line(
                "empty",
                crate::setup::count().unwrap_or(&nothing),
                empty,
                now,
                chrome,
            )
            .into_any_element()
        }
    };
    let heading = project.clone().unwrap_or_else(|| {
        if read {
            copy::text("views.new_task").to_owned()
        } else {
            "DeepBuild".to_owned() // copy-exception: the product's name stays as written
        }
    });
    let blank = project.is_none() && crate::plain::planted("blank-first-page");
    let heading = (!blank).then(|| {
        page_title(title("home-title", heading), chrome)
            .mt(sizes().space(4))
            .into_any_element()
    });
    let content = div().flex().flex_col().when(!blank, |content| {
        content.child(line).children(
            project
                .is_some()
                .then(|| placed("home").into_iter().enumerate().map(placed_box))
                .into_iter()
                .flatten(),
        )
    });
    page.child(in_lane(
        Some(format!("home:{}", project.as_deref().unwrap_or_default()).into()),
        heading,
        content,
        true,
    ))
}
