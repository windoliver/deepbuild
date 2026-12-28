#include <sys/socket.h>
#include <sys/time.h>

static const long TICK_US = 15625;

static int read_timeout_in_whole_ticks(int fd, int level, int name, const void *value, socklen_t len) {
  if (level == SOL_SOCKET && name == SO_RCVTIMEO && len == sizeof(struct timeval)) {
    struct timeval asked = *(const struct timeval *)value;
    long long us = (long long)asked.tv_sec * 1000000 + asked.tv_usec;
    if (us > 0) {
      long long ticked = (us + TICK_US - 1) / TICK_US * TICK_US;
      struct timeval waited = { (time_t)(ticked / 1000000), (suseconds_t)(ticked % 1000000) };
      return setsockopt(fd, level, name, &waited, len);
    }
  }
  return setsockopt(fd, level, name, value, len);
}

__attribute__((used)) static const struct { const void *replacement; const void *replaced; } interposed[]
    __attribute__((section("__DATA,__interpose"))) = {
  { (const void *)read_timeout_in_whole_ticks, (const void *)setsockopt },
};
