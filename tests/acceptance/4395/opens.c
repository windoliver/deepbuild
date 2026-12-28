#include <fcntl.h>
#include <sys/mman.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
#include <unistd.h>

static int out = -1;

static void note(const char *what, int fd, const char *path) {
  if (out < 0) {
    const char *file = getenv("OPENS_4395");
    if (!file) return;
    out = open(file, O_WRONLY | O_CREAT | O_APPEND, 0600);
    if (out < 0) return;
  }
  char line[1400];
  int n = snprintf(line, sizeof line, "%s %llu %d %d %s\n", what, (unsigned long long)clock_gettime_nsec_np(CLOCK_UPTIME_RAW), (int)getpid(), fd, path ? path : "");
  if (n > 0) write(out, line, n < (int)sizeof line ? (size_t)n : sizeof line - 1);
}

static int noted_open(const char *path, int flags, ...) {
  mode_t mode = 0;
  if (flags & O_CREAT) {
    va_list ap;
    va_start(ap, flags);
    mode = (mode_t)va_arg(ap, int);
    va_end(ap);
  }
  int fd = open(path, flags, mode);
  note("open", fd, path);
  return fd;
}

static int noted_openat(int dir, const char *path, int flags, ...) {
  mode_t mode = 0;
  if (flags & O_CREAT) {
    va_list ap;
    va_start(ap, flags);
    mode = (mode_t)va_arg(ap, int);
    va_end(ap);
  }
  int fd = openat(dir, path, flags, mode);
  note("open", fd, path);
  return fd;
}

static int noted_close(int fd) {
  if (fd != out) note("close", fd, 0);
  return close(fd);
}

static void *noted_mmap(void *addr, size_t len, int prot, int flags, int fd, off_t offset) {
  void *at = mmap(addr, len, prot, flags, fd, offset);
  if (fd >= 0 && at != MAP_FAILED) note("mmap", fd, 0);
  return at;
}

__attribute__((destructor)) static void noted_exit(void) { note("exit", -1, 0); }

__attribute__((used)) static struct { const void *by; const void *of; } interposed[] __attribute__((section("__DATA,__interpose"))) = {
  {(const void *)noted_open, (const void *)open},
  {(const void *)noted_openat, (const void *)openat},
  {(const void *)noted_close, (const void *)close},
  {(const void *)noted_mmap, (const void *)mmap},
};
