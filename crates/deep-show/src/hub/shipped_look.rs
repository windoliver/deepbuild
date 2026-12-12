use deep_canvas_marks::look::{self, Look};

pub fn shipped_look() -> Look {
    let def = look::shipped("clean").expect("the clean look ships");
    let bundled: Vec<&str> = deep_text::FACES.iter().map(|f| f.file).collect();
    look::resolve(&def, &bundled).expect("the clean look resolves")
}
