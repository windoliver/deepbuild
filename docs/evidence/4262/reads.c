#include <stdio.h>
#include <sys/socket.h>
#include <sys/time.h>
#include <time.h>

int main(void) {
  int pair[2];
  socketpair(AF_UNIX, SOCK_STREAM, 0, pair);
  struct timeval one_ms = {0, 1000};
  setsockopt(pair[0], SOL_SOCKET, SO_RCVTIMEO, &one_ms, sizeof one_ms);
  struct timespec from, to;
  char byte;
  clock_gettime(CLOCK_MONOTONIC, &from);
  for (int i = 0; i < 50; i++) recv(pair[0], &byte, 1, 0);
  clock_gettime(CLOCK_MONOTONIC, &to);
  double ms = (to.tv_sec - from.tv_sec) * 1e3 + (to.tv_nsec - from.tv_nsec) / 1e6;
  printf("50 reads with a 1 ms timeout took %.0f ms, %.1f ms each\n", ms, ms / 50);
  return 0;
}
