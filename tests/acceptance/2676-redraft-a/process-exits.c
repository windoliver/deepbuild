#include <sys/event.h>
#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>

int main(int argc, char **argv) {
  if (argc < 3) return 2;
  int keep = atoi(argv[1]);
  int count = argc - 2;
  pid_t *pids = calloc((size_t)count, sizeof(pid_t));
  int *alive = calloc((size_t)count, sizeof(int));
  int q = kqueue();
  if (!pids || !alive || q < 0) return 2;
  int live = 0;
  for (int i = 0; i < count; i++) {
    pids[i] = (pid_t)atoi(argv[i + 2]);
    struct kevent on_exit;
    EV_SET(&on_exit, pids[i], EVFILT_PROC, EV_ADD | EV_ONESHOT, NOTE_EXIT, 0, NULL);
    if (kevent(q, &on_exit, 1, NULL, 0, NULL) == 0) {
      alive[i] = 1;
      live++;
    } else if (errno != ESRCH) {
      return 2;
    }
  }
  while (live > keep) {
    struct kevent ended;
    if (kevent(q, NULL, 0, &ended, 1, NULL) != 1) {
      if (errno == EINTR) continue;
      return 2;
    }
    for (int i = 0; i < count; i++) {
      if (alive[i] && pids[i] == (pid_t)ended.ident) {
        alive[i] = 0;
        live--;
      }
    }
  }
  for (int i = 0; i < count; i++) if (alive[i]) printf("%d\n", pids[i]);
  return 0;
}
