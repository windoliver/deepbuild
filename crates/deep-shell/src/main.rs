use std::time::Instant;

use deep_shell::ui::prelude::*;
use deep_shell::ui::{
    application, bounds, div, point, px, rgb, size, AnyView, Context, Entity, Role, Style,
    TitlebarOptions, Window, WindowBounds, WindowOptions,
};

const ROW: f32 = 28.;
const ROWS: usize = 1000;

struct Session {
    index: usize,
    waiting: bool,
}

impl Render for Session {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let state = if self.waiting { "waiting" } else { "running" };
        let title = format!("Session {:04}: fix the build", self.index + 1);
        div()
            .id(("row", self.index))
            .role(Role::ListItem)
            .aria_label(format!("{title}, {state}"))
            .aria_position_in_set(self.index + 1)
            .aria_size_of_set(ROWS)
            .aria_row_index(self.index)
            .flex()
            .items_center()
            .justify_between()
            .px(px(12.))
            .w_full()
            .h(px(ROW))
            .hover(|s| s.bg(rgb(0xE6E6E3)))
            .child(title)
            .child(state)
    }
}

struct Sessions {
    rows: Vec<Entity<Session>>,
}

impl Render for Sessions {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div().flex().size_full().bg(rgb(0xFAFAF9)).child(
            div()
                .id("sessions")
                .role(Role::List)
                .aria_label("Sessions")
                .flex()
                .flex_col()
                .w(px(360.))
                .h_full()
                .overflow_y_scroll()
                .bg(rgb(0xF2F2F0))
                .children(self.rows.iter().map(|row| {
                    AnyView::from(row.clone())
                        .cached(Style::default().w_full().h(px(ROW)).flex_shrink_0())
                })),
        )
    }
}

fn main() {
    let started = Instant::now();
    let exit_after_first_frame = std::env::var_os("DEEP_APP_EXIT_AFTER_FIRST_FRAME").is_some();
    application().run(move |cx| {
        let options = WindowOptions {
            window_bounds: Some(WindowBounds::Windowed(bounds(
                point(px(120.), px(120.)),
                size(px(1100.), px(720.)),
            ))),
            titlebar: Some(TitlebarOptions {
                title: Some("DeepBuild".into()),
                ..Default::default()
            }),
            ..WindowOptions::default()
        };
        cx.open_window(options, move |window, cx| {
            window.on_next_frame(move |_, cx| {
                eprintln!(
                    "first-frame-ms {:.1}",
                    started.elapsed().as_secs_f64() * 1000.
                );
                if exit_after_first_frame {
                    cx.quit();
                }
            });
            let rows = (0..ROWS)
                .map(|index| {
                    cx.new(|_| Session {
                        index,
                        waiting: index % 7 == 0,
                    })
                })
                .collect();
            cx.new(|_| Sessions { rows })
        })
        .expect("a window");
    });
}
