#include <crt_externs.h>
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>

__attribute__((constructor)) static void record_this_process_start(void) {
  const char *log = getenv("DEEP_2140_STARTS");
  if (!log || !*log) return;
  char line[16384];
  size_t room = sizeof line - 32;
  size_t at = (size_t)snprintf(line, sizeof line, "{\"pid\":%d,\"ppid\":%d,\"argv\":[", getpid(), getppid());
  int argc = *_NSGetArgc();
  char **argv = *_NSGetArgv();
  for (int i = 0; i < argc && at < room; i++) {
    if (i) line[at++] = ',';
    line[at++] = '"';
    for (const unsigned char *c = (const unsigned char *)argv[i]; *c && at < room; c++) {
      if (*c == '"' || *c == '\\') {
        line[at++] = '\\';
        line[at++] = (char)*c;
      } else if (*c < 0x20) {
        at += (size_t)snprintf(line + at, sizeof line - at, "\\u%04x", *c);
      } else {
        line[at++] = (char)*c;
      }
    }
    line[at++] = '"';
  }
  at += (size_t)snprintf(line + at, sizeof line - at, "]}\n");
  int fd = open(log, O_WRONLY | O_APPEND | O_CREAT, 0600);
  if (fd < 0) return;
  (void)write(fd, line, at);
  close(fd);
}
