fn main() {
    #[cfg(unix)]
    std::process::exit(deep_supervisor::cli::run());
    #[cfg(windows)]
    std::process::exit(deep_supervisor::windows::run());
}
