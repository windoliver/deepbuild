#define _GNU_SOURCE
#include <dlfcn.h>
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/types.h>
#include <unistd.h>

static ssize_t (*real_write)(int, const void *, size_t);
static int control_fd = -1;
static int log_fd = -1;
static char program[64] = "?";

__attribute__((constructor)) static void opened_at_load(void) {
  real_write = dlsym(RTLD_NEXT, "write");
  const char *control = getenv("FAULT_CONTROL");
  const char *log = getenv("FAULT_LOG");
  if (control) control_fd = open(control, O_RDONLY | O_CLOEXEC);
  if (log) log_fd = open(log, O_WRONLY | O_APPEND | O_CREAT | O_CLOEXEC, 0600);
  int fd = open("/proc/self/comm", O_RDONLY | O_CLOEXEC);
  ssize_t n = fd < 0 ? 0 : read(fd, program, sizeof program - 1);
  if (fd >= 0) close(fd);
  program[n > 0 ? n - 1 : 0] = 0;
}

static int path_under_watch(int fd, char *path, size_t size) {
  const char *watch = getenv("FAULT_WATCH");
  if (!watch) return 0;
  char link[64];
  snprintf(link, sizeof link, "/proc/self/fd/%d", fd);
  ssize_t n = readlink(link, path, size - 1);
  if (n < 0) return 0;
  path[n] = 0;
  return strncmp(path, watch, strlen(watch)) == 0;
}

static char asked_fault(void) {
  char line[128];
  ssize_t n = control_fd < 0 ? 0 : pread(control_fd, line, sizeof line - 1, 0);
  if (n <= 0) return 'n';
  line[n] = 0;
  char *name = strchr(line, ' ');
  if (!name) return 'n';
  name++;
  name[strcspn(name, "\n")] = 0;
  return strcmp(name, program) == 0 ? line[0] : 'n';
}

ssize_t write(int fd, const void *bytes, size_t n) {
  if (!real_write) real_write = dlsym(RTLD_NEXT, "write");
  int kept_errno = errno;
  char path[PATH_MAX];
  if (fd == log_fd || !path_under_watch(fd, path, sizeof path)) {
    errno = kept_errno;
    return real_write(fd, bytes, n);
  }
  char fault = asked_fault();
  char line[PATH_MAX + 128];
  int length = snprintf(line, sizeof line, "%c\t%s\t%s\n", fault, program, path);
  if (log_fd >= 0) real_write(log_fd, line, (size_t)length);
  errno = kept_errno;
  if (fault == 'f') {
    errno = ENOSPC;
    return -1;
  }
  if (fault == 't') {
    ssize_t half = real_write(fd, bytes, n / 2);
    return half < 0 ? half : (ssize_t)n;
  }
  return real_write(fd, bytes, n);
}
