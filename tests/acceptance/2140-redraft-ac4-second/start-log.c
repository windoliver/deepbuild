#include <crt_externs.h>
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>

__attribute__((constructor)) static void log_this_process_start(void) {
  const char *path = getenv("DEEP_START_LOG");
  if (path == NULL) return;
  char line[8192];
  size_t room = sizeof line - 1;
  int n = snprintf(line, room, "%d", (int)getpid());
  int argc = *_NSGetArgc();
  char **argv = *_NSGetArgv();
  for (int i = 0; i < argc && n >= 0 && (size_t)n < room; i++) {
    n += snprintf(line + n, room - (size_t)n, "\t%s", argv[i]);
  }
  if (n < 0) return;
  if ((size_t)n > room) n = (int)room;
  line[n++] = '\n';
  int fd = open(path, O_WRONLY | O_APPEND | O_CREAT, 0600);
  if (fd < 0) return;
  ssize_t written = write(fd, line, (size_t)n);
  (void)written;
  close(fd);
}
