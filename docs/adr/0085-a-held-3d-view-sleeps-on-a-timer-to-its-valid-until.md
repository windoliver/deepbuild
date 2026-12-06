# 0085: A held 3D view sleeps on a timer to its valid_until and asks for that frame ahead

Status: accepted (#3516).

- **The window sleeps through a hold.** When the app's 3D view (`crates/deep-app/src/scene_view.rs`) has no frame due, none under way and its newest one on screen, it asks for no window frame. If the last frame has a `valid_until`, a timer wakes the panel at that time on the view's clock. A due frame, one under way and one drawn but not shown still ask for the next refresh, so a revision, a resize, input and a finished slot are drawn at once.
- **The frame at `valid_until` is asked for ahead.** The timer asks the render thread for the frame at `valid_until` as long before it as the last frame took to draw plus one refresh, without drawing the window. At `valid_until` it wakes the panel, which latches the finished slot. Asking only at `valid_until` puts the frame on screen one to two refreshes late: one refresh to paint and ask, then the draw, then one more refresh to latch.
- **The wait goes in steps.** A long `dispatch_after` timer gets leeway of about a tenth of its interval, more for an app that isn't in front; a 2 s hold woke about 100 ms late. The view waits in steps of four fifths of the time left, ending with one under 2 ms. That is about six wakeups for a 2 s hold, and no window frame.
- **The canvas fixture's `on_ask` window is not capped while inactive.** The fixture never focuses its window. GPUI caps an inactive window at 30 Hz, so the window's frames would count that cap, not the view. Its other modes keep the cap.
