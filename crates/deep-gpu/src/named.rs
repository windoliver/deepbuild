#[macro_export]
macro_rules! named {
    ($(#[$on_enum:meta])* $vis:vis enum $Enum:ident {
        $($(#[$on_row:meta])* $Row:ident $(($Held:ty))? $(= $name:pat)?),* $(,)?
    }) => {
        $(#[$on_enum])*
        $vis enum $Enum {
            $($(#[$on_row])* $Row $(($Held))?,)*
        }

        impl $Enum {
            $vis fn named(name: &str) -> Option<$Enum> {
                Some(match name {
                    $($($name => $Enum::$Row,)?)*
                    _ => return None,
                })
            }
        }
    };
}
