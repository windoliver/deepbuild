# #2439 evidence: a look's ruled paper and pencil strokes are drawn

The pictures and the film are on `refs/evidence/2439`; `media.json` lists them. "Before" is main at `0f880034dd`, "after" is this change. Both sides are debug builds of the real app programs (`deep-show`, `deep-gpu`), drawn on Dec 24 from the film in `tests/fixtures/films/strokes-and-paper` and from two pages in the `chalk` and `dark_math` looks. Labels are in a strip outside the frame.

| File | Shows |
|---|---|
| `app-window.png` | The notebook film's last frame in the app's window, before and after |
| `app-window-film.mp4` | The whole film in the app's window, before and after, 10 s |
| `still.png` | The same frame as a still, before and after |
| `chalk-window.png` | A `chalk` page in the app's window, before and after |
| `dark-math-window.png` | A `dark_math` page in the app's window, before and after |
| `web-page.png` | The film exported as a web page and opened in a browser at 9.5 s, on main's player and on this change's |

The after pictures show the rules, the margin, the grid and the pencil and chalk strokes. The film shows a stroke that draws itself on keep the part it has already drawn.

The web page at 9.5 s and the app's still are the same picture: 0 of 921,600 pixels differ. The page was exported once and the player inside it swapped, so only the player differs between its two sides. That player was built from this branch merged with main at `d1986341d0`. One built from this branch merged with main at `590cd351f8` draws the same page, again with 0 pixels off the still. The change landed with main's player, which draws the page flat. The committed player, built on `7b39fb120d`, draws the page as the still, 0 pixels off.
