# 0167: The flash check draws the scene

Status: accepted (#6311). `docs/canvas-primitives.md` (Flicker check) says what a flash is.

`film.flicker` played a film and read each frame's light. It drew the flat items of a page and nothing else, so a 3D film was an empty page at every moment: a room whose sun strobed four times a second passed, with every frame counted as analyzed.

- **One reel plays a film for every check that reads its pictures.** `Reel` in `crates/deep-show/src/films.rs` holds the form that is drawn, the rendition and the size. The flash check, its rule for reseeded frames and the measure of a film's motion all draw through it.
- **A 3D page's frame is the frame the app shows**: the scene, with the flat items over it, one sample for each pixel and no blur. A flash is a change of light over a quarter of the view. More samples move the edges of things, and a flash isn't at an edge.
- **Both renditions are drawn in 3D too.** Under reduced motion a page whose transport holds is drawn at one moment, its start, with everything on it, so its tour doesn't run there. A film's camera cuts in the middle of its move. The design dissolves such a cut over 200 ms. A scene takes one camera, so here it is a plain cut, which is the harder picture for the check. A `follow` still glides there, as it does in every session.
- **A page's form is worked out once, in the order an export works it out**: its arrangement, then its world and its programs, then its arrays, then its tour. So a film whose own program strobes it flashes too, as does one that its tour switches on and off. Before, the check drew such a page as if its program had never run. Its videos and its captions are on the frame as well. The form holds the page's own entries and none of yours: what you pressed doesn't change what a check says.
- **A frame drawn again is drawn in its own rendition.** The rule for reseeded frames draws some of them a second time from nothing and compares. It drew the second one as made. So every page that moves and holds still under reduced motion was told that it draws from a new seed each time, which it doesn't.
- **What can't be drawn is `BLOCKED` by name**, with the rendition, the code and the path. The counters count the frames that were drawn. A frame whose GPU work failed is one of these: `gpu_failed`, with the label of the work ([0092](0092-a-failed-command-buffer-reads-through-a-carried-hal-patch.md)).
- **The check takes no turn on the GPU for itself**, like the other checks that read pixels. Only what is timed needs one.
