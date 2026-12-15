#include <os/log.h>
#include <poll.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>

static double seconds_since(struct timespec start) {
  struct timespec now;
  clock_gettime(CLOCK_MONOTONIC, &now);
  return (double)(now.tv_sec - start.tv_sec) + (double)(now.tv_nsec - start.tv_nsec) / 1e9;
}

int main(int argc, char **argv) {
  if (argc < 3) return 2;
  long rate = atol(argv[1]);
  double seconds = atof(argv[2]);
  long total = (long)(rate * seconds);
  struct pollfd go = {0, POLLIN, 0};
  while (poll(&go, 1, 100) == 0) os_log(OS_LOG_DEFAULT, "deepbuild-2676-prime");
  struct timespec start;
  clock_gettime(CLOCK_MONOTONIC, &start);
  long written = 0;
  int mark = 3;
  while (written < total) {
    long due = (long)(seconds_since(start) * rate);
    if (due > total) due = total;
    while (written < due) {
      os_log(OS_LOG_DEFAULT, "deepbuild-2676-load %ld", written);
      written++;
    }
    for (; mark < argc && written >= (long)(rate * atof(argv[mark])); mark++) {
      printf("mark %s\n", argv[mark]);
      fflush(stdout);
    }
    struct timespec nap = {0, 500000};
    nanosleep(&nap, NULL);
  }
  printf("done %ld %.3f\n", written, seconds_since(start));
  return 0;
}
