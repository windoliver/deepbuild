#ifdef __linux__
#define _GNU_SOURCE
#include <pty.h>
#else
#include <util.h>
#endif
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <sys/select.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/un.h>
#include <sys/wait.h>
#include <unistd.h>

#include "../../../packages/supervisor/native/pty.c"

int deep_supervisor_pty_host(const char *dir, int cols, int rows, int protocol, const char *lock, const char *plants, char **argv) {
  return host(dir, cols, rows, protocol, lock, plants, argv);
}
