fn main() {
    #[cfg(unix)]
    std::process::exit(deep_supervisor::cli::run());
    #[cfg(not(unix))]
    std::process::exit(2);
}
