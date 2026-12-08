fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    std::process::exit(deep_codecs::serve(deep_codecs::DECODE_WORKER, &args));
}
