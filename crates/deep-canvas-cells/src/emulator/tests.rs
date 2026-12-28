use super::{Terminal, COMMAND_BYTES, G};

fn text(t: &Terminal) -> Vec<String> {
    (0..t.rows()).map(|y| Terminal::text_of(t.row(y))).collect()
}

#[test]
fn lines_scroll_into_history_and_the_cursor_row_is_empty() {
    let mut t = Terminal::new(10, 3, 100);
    t.feed(b"a\r\nb\r\nc\r\nd\r\n");
    assert_eq!(text(&t), ["c", "d", ""]);
    assert_eq!(t.history_len(), 2);
    assert_eq!(t.history_text(0), "a");
}

#[test]
fn an_escape_split_across_feeds_reads_as_one() {
    let mut t = Terminal::new(10, 3, 0);
    for b in b"\x1b]52;c;?\x07x" {
        t.feed(&[*b]);
    }
    assert_eq!(t.clipboard.reads_refused, 1);
    assert_eq!(text(&t)[0], "x");
}

#[test]
fn every_form_of_the_clipboard_read_is_refused_and_a_write_is_shown() {
    let mut t = Terminal::new(10, 3, 0);
    let forms: [&[u8]; 4] = [
        b"\x1b]52;c;?\x07",
        b"\x1b]52;;?\x1b\\",
        "\u{9d}52;p;?\u{9c}".as_bytes(),
        "\x1b]52;s;?\u{9c}".as_bytes(),
    ];
    for f in forms {
        t.feed(f);
    }
    t.feed(b"\x1b]52;c;aGk=\x07ok");
    assert_eq!(t.clipboard.reads_refused, 4);
    assert_eq!(t.clipboard.writes, ["aGk="]);
    assert_eq!(text(&t)[0], "ok");
}

#[test]
fn a_cursor_report_inside_a_synchronized_update_names_the_cursor_the_program_moved() {
    let mut t = Terminal::new(20, 6, 0);
    t.feed(b"\x1b[?2026h\x1b[5;10H\x1b[6n");
    assert_eq!(t.replies, b"\x1b[5;10R");
    assert_eq!(t.cursor(), (0, 0));
}

#[test]
fn a_resize_inside_a_synchronized_update_still_shows_the_frame_before_it() {
    let mut t = Terminal::new(6, 2, 0);
    t.feed(b"whole\x1b[?2026h\x1b[2J\x1b[Hha");
    t.resize(8, 3);
    assert_eq!(text(&t)[0], "whole");
    assert_eq!(t.row(2).len(), 8);
    t.feed(b"\x1b[?2026l");
    assert_eq!(text(&t)[0], "ha");
}

#[test]
fn an_update_opened_after_another_closed_has_a_number_of_its_own() {
    let mut t = Terminal::new(6, 2, 0);
    t.feed(b"\x1b[?2026h");
    let first = t.update_open();
    t.feed(b"\x1b[?2026h\x1b[?2026l\x1b[?2026h");
    assert!(first.is_some() && t.update_open().is_some() && t.update_open() != first);
    t.close_update();
    assert_eq!(t.update_open(), None);
}

#[test]
fn a_program_that_exits_leaves_no_scroll_region_and_no_held_update() {
    let mut t = Terminal::new(4, 3, 10);
    t.feed(b"\x1b[2;3r\x1b[?2026h");
    t.reset_modes();
    t.feed(b"\x1b[Ha\r\nb\r\nc\r\nd");
    assert_eq!(text(&t), ["b", "c", "d"]);
    assert_eq!(t.history_len(), 1);
}

#[test]
fn a_selection_over_a_wide_character_that_wrapped_copies_no_blank_the_program_never_wrote() {
    let mut t = Terminal::new(5, 2, 0);
    t.feed("ab\u{4e2d}\u{4e2d}".as_bytes());
    assert_eq!(text(&t), ["ab\u{4e2d}", "\u{4e2d}"]);
    assert_eq!(t.copy((0, 0), (4, 1)), "ab\u{4e2d}\u{4e2d}");
}

#[test]
fn a_command_past_its_cap_still_ends_at_the_two_byte_terminator() {
    let mut t = Terminal::new(8, 1, 0);
    t.feed(b"\x1b]2;");
    t.feed(&vec![b'a'; COMMAND_BYTES + 10]);
    t.feed(b"\xc2\x9cshown");
    assert_eq!(text(&t)[0], "shown");
    assert_eq!(t.parser.osc.dropped, 13);
}

#[test]
fn a_zero_width_character_outside_the_combining_blocks_joins_its_cell() {
    let mut t = Terminal::new(4, 1, 0);
    t.feed("\u{e01}\u{e31}b".as_bytes());
    assert_eq!(t.row(0)[0].g.text(), "\u{e01}\u{e31}");
    assert_eq!(t.cursor().0, 2);
}

#[test]
fn a_combining_mark_joins_its_cell() {
    let mut t = Terminal::new(10, 3, 0);
    t.feed("e\u{301}x".as_bytes());
    assert_eq!(t.row(0)[0].g.text(), "e\u{301}");
    assert_eq!(t.row(0)[1].g, G::One('x'));
}

#[test]
fn a_full_line_wraps_only_when_the_next_character_comes() {
    let mut t = Terminal::new(3, 3, 0);
    t.feed(b"abc");
    assert_eq!(t.cursor(), (2, 0));
    t.feed(b"\r\n");
    assert_eq!(text(&t), ["abc", "", ""]);
    t.feed(b"abcd");
    assert_eq!(text(&t), ["abc", "abc", "d"]);
}

#[test]
fn a_cursor_saved_before_a_smaller_resize_restores_inside_the_grid() {
    let mut t = Terminal::new(80, 24, 0);
    t.feed(b"\x1b[24;80H\x1b7");
    t.resize(40, 10);
    t.feed(b"\x1b8x");
    assert_eq!(text(&t)[9].chars().count(), 40);
    assert!(text(&t)[9].ends_with('x'));
}

#[test]
fn a_resize_clamps_the_saved_cursor_as_it_clamps_the_cursor() {
    let mut t = Terminal::new(200, 50, 0);
    t.feed(b"\x1b[50;200H\x1b7");
    t.resize(80, 24);
    t.resize(200, 50);
    assert_eq!(t.cursor(), (79, 23));
    t.feed(b"\x1b8");
    assert_eq!(t.cursor(), (79, 23));
}

#[test]
fn a_move_or_erase_by_the_largest_count_stops_at_the_edge() {
    let mut t = Terminal::new(10, 5, 0);
    t.feed(b"\n\x1b[65535B");
    assert_eq!(t.cursor().1, 4);
    t.feed(b"\x1b[5;2H\x1b[65535C");
    assert_eq!(t.cursor().0, 9);
    t.feed(b"\x1b[1;1Habcdefghij\x1b[1;2H\x1b[65535X");
    assert_eq!(text(&t)[0], "a");
}

#[test]
fn no_sequence_with_any_count_leaves_the_cursor_off_the_grid() {
    const COUNTS: [u16; 14] = [0, 1, 2, 4, 5, 6, 9, 10, 11, 255, 256, 32767, 32768, 65535];
    for (cols, rows) in [(10u16, 5u16), (1, 1), (3, 2)] {
        for end in 0x40u8..=0x7e {
            for lead in ["", "?", ">", "<", "="] {
                for first in COUNTS {
                    for second in [None, Some(1u16), Some(65535)] {
                        for alt in [false, true] {
                            let mut t = Terminal::new(cols, rows, 0);
                            if alt {
                                t.feed(b"\x1b[?1049h");
                            }
                            t.feed(b"\x1b[999;999H");
                            let end = char::from(end);
                            let sequence = match second {
                                Some(second) => format!("\x1b[{lead}{first};{second}{end}"),
                                None => format!("\x1b[{lead}{first}{end}"),
                            };
                            t.feed(sequence.as_bytes());
                            t.feed(b"xy\r\nz");
                            let (x, y) = t.cursor();
                            assert!(
                                x < t.cols() && y < t.rows(),
                                "{sequence:?} on {cols} by {rows} left the cursor at ({x}, {y})"
                            );
                            assert!(
                                (0..t.rows()).all(|r| t.row(r).len() == usize::from(t.cols())),
                                "{sequence:?} on {cols} by {rows} changed a row's width"
                            );
                        }
                    }
                }
            }
        }
    }
}

#[test]
fn a_cursor_saved_anywhere_restores_inside_the_grid_after_any_resize() {
    let saves: [&[u8]; 3] = [b"\x1b7", b"\x1b[s", b"\x1b[?1049h"];
    let restores: [&[u8]; 3] = [b"\x1b8", b"\x1b[u", b"\x1b[?1049l"];
    let places: [&[u8]; 4] = [
        b"\x1b[1;1H",
        b"\x1b[999;999H",
        b"\x1b[999;1H",
        b"\x1b[1;999H",
    ];
    for (cols, rows) in [(80u16, 24u16), (10, 5), (1, 1)] {
        for (to_cols, to_rows) in [(1u16, 1u16), (2, 2), (40, 10), (200, 60)] {
            for save in saves {
                for restore in restores {
                    for place in places {
                        let mut t = Terminal::new(cols, rows, 0);
                        t.feed(place);
                        t.feed(save);
                        t.resize(to_cols, to_rows);
                        t.feed(restore);
                        t.feed(b"x");
                        let (x, y) = t.cursor();
                        assert!(
                            x < t.cols() && y < t.rows(),
                            "a cursor saved on {cols} by {rows} came back at ({x}, {y}) on {to_cols} by {to_rows}"
                        );
                    }
                }
            }
        }
    }
}

#[test]
fn a_line_inserted_or_deleted_after_a_full_line_ends_the_wait_to_wrap() {
    let cases: [(&[u8], [&str; 3]); 2] = [
        (b"\x1b[L", ["   y", "abcd", ""]),
        (b"\x1b[M", ["   y", "", ""]),
    ];
    for (edit, rows) in cases {
        let mut t = Terminal::new(4, 3, 0);
        t.feed(b"abcd");
        t.feed(edit);
        t.feed(b"y");
        assert_eq!(text(&t), rows);
    }
}
