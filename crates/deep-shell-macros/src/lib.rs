use proc_macro::{TokenStream, TokenTree};

#[proc_macro_attribute]
pub fn test(_: TokenStream, item: TokenStream) -> TokenStream {
    let Some(name) = name_of(&item) else {
        return "compile_error!(\"#[deep_shell::ui::test] goes on a function\");"
            .parse()
            .expect("a compile error parses");
    };
    format!(
        "#[test] fn {name}() {{ {item} {name}(&mut ::deep_shell::ui::TestAppContext::single()); }}"
    )
    .parse()
    .expect("the wrapped test parses")
}

fn name_of(item: &TokenStream) -> Option<String> {
    let mut tokens = item.clone().into_iter();
    while let Some(token) = tokens.next() {
        if matches!(&token, TokenTree::Ident(ident) if ident.to_string() == "fn") {
            return match tokens.next() {
                Some(TokenTree::Ident(name)) => Some(name.to_string()),
                _ => None,
            };
        }
    }
    None
}
