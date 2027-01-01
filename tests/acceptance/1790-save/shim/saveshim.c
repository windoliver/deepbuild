#define _GNU_SOURCE
#include <dlfcn.h>
#include <errno.h>
#include <fcntl.h>
#include <fnmatch.h>
#include <limits.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/types.h>
#include <sys/uio.h>
#include <unistd.h>

#define NEXT(name) ((__typeof__(&name))dlsym(RTLD_NEXT, #name))
#define ANSWER_TEXT "outcome"
#define LINE_MAX_BYTES (2 * PATH_MAX + 256)

struct shared {
  long long armed;
  long long count;
  long long fail_at;
  long long data_end;
  long long sync_ids;
  char numbered_files[256];
};

static struct shared *state;
static const char *root;
static size_t root_length;
static int log_fd = -1;
static int data_fd = -1;

__attribute__((constructor)) static void start(void) {
  const char *state_path = getenv("SAVE_SHIM_STATE");
  const char *log_path = getenv("SAVE_SHIM_LOG");
  const char *data_path = getenv("SAVE_SHIM_DATA");
  const char *watched_root = getenv("SAVE_SHIM_ROOT");
  if (!state_path || !log_path || !data_path || !watched_root) return;
  int fd = NEXT(open)(state_path, O_RDWR | O_CLOEXEC);
  if (fd < 0) return;
  void *at = mmap(NULL, sizeof(struct shared), PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0);
  close(fd);
  if (at == MAP_FAILED) return;
  log_fd = NEXT(open)(log_path, O_WRONLY | O_APPEND | O_CREAT | O_CLOEXEC, 0600);
  data_fd = NEXT(open)(data_path, O_WRONLY | O_CREAT | O_CLOEXEC, 0600);
  if (log_fd < 0 || data_fd < 0) return;
  root = watched_root;
  root_length = strlen(root);
  state = at;
}

static int rebuilt_by_sqlite(const char *path) {
  size_t n = strlen(path);
  return n > 4 && strcmp(path + n - 4, "-shm") == 0;
}
static int watched(const char *path) {
  return state && strncmp(path, root, root_length) == 0 && (path[root_length] == '/' || path[root_length] == 0) && !rebuilt_by_sqlite(path);
}

static void emit(const char *line) {
  int kept = errno;
  ssize_t ignored = NEXT(write)(log_fd, line, strlen(line));
  (void)ignored;
  errno = kept;
}

static int path_of(int fd, char *out) {
  char link_path[64];
  snprintf(link_path, sizeof link_path, "/proc/self/fd/%d", fd);
  ssize_t n = readlink(link_path, out, PATH_MAX - 1);
  if (n < 0) return -1;
  out[n] = 0;
  return 0;
}

static int watched_file(int fd, char *path, struct stat *st) {
  int kept = errno;
  int is = state && fd != log_fd && fd != data_fd && fstat(fd, st) == 0 && S_ISREG(st->st_mode) && path_of(fd, path) == 0 && watched(path);
  errno = kept;
  return is;
}

static void full_path(int dir, const char *path, char *out) {
  char joined[2 * PATH_MAX];
  char folder[PATH_MAX];
  if (path[0] == '/') snprintf(joined, sizeof joined, "%s", path);
  else if (dir == AT_FDCWD && getcwd(folder, sizeof folder)) snprintf(joined, sizeof joined, "%s/%s", folder, path);
  else if (dir != AT_FDCWD && path_of(dir, folder) == 0) snprintf(joined, sizeof joined, "%s/%s", folder, path);
  else snprintf(joined, sizeof joined, "%s", path);
  size_t length = strlen(joined);
  while (length > 1 && joined[length - 1] == '/') joined[--length] = 0;
  char *slash = strrchr(joined, '/');
  char real[PATH_MAX];
  if (slash && slash != joined) {
    *slash = 0;
    if (realpath(joined, real)) {
      snprintf(out, 2 * PATH_MAX, "%s/%s", real, slash + 1);
      return;
    }
    *slash = '/';
  }
  snprintf(out, 2 * PATH_MAX, "%s", joined);
}

static long long keep_bytes(const struct iovec *v, int parts, size_t length) {
  long long at = __atomic_fetch_add(&state->data_end, (long long)length, __ATOMIC_SEQ_CST);
  long long to = at;
  size_t left = length;
  for (int i = 0; i < parts && left > 0; i++) {
    size_t n = v[i].iov_len < left ? v[i].iov_len : left;
    size_t done = 0;
    while (done < n) {
      ssize_t w = NEXT(pwrite)(data_fd, (const char *)v[i].iov_base + done, n - done, (off_t)(to + (long long)done));
      if (w <= 0) return at;
      done += (size_t)w;
    }
    to += (long long)n;
    left -= n;
  }
  return at;
}

static void tell_answer(int fd, const struct iovec *v, int parts) {
  struct stat st;
  int kept = errno;
  if (state && fstat(fd, &st) == 0 && S_ISSOCK(st.st_mode)) {
    for (int i = 0; i < parts; i++) {
      if (!memmem(v[i].iov_base, v[i].iov_len, ANSWER_TEXT, strlen(ANSWER_TEXT))) continue;
      char line[64];
      snprintf(line, sizeof line, "A\t%d\n", (int)getpid());
      emit(line);
      break;
    }
  }
  errno = kept;
}

static int refuses(int fd, const struct iovec *v, int parts) {
  struct stat st;
  char path[PATH_MAX];
  if (!watched_file(fd, path, &st) || !__atomic_load_n(&state->armed, __ATOMIC_SEQ_CST)) return 0;
  if (state->numbered_files[0] && fnmatch(state->numbered_files, path + root_length + 1, FNM_PATHNAME) != 0) return 0;
  long long n = __atomic_add_fetch(&state->count, 1, __ATOMIC_SEQ_CST);
  if (n != __atomic_load_n(&state->fail_at, __ATOMIC_SEQ_CST)) return 0;
  size_t length = 0;
  for (int i = 0; i < parts; i++) length += v[i].iov_len;
  long long at = keep_bytes(v, parts, length);
  char line[LINE_MAX_BYTES];
  snprintf(line, sizeof line, "F\t%lld\t%zu\t%s\n", at, length, path);
  emit(line);
  errno = EIO;
  return 1;
}

static void wrote(int fd, const struct iovec *v, int parts, ssize_t done, long long offset) {
  struct stat st;
  char path[PATH_MAX];
  if (done <= 0 || !watched_file(fd, path, &st)) return;
  int kept = errno;
  if (offset < 0) offset = (long long)lseek(fd, 0, SEEK_CUR) - done;
  long long at = keep_bytes(v, parts, (size_t)done);
  char line[LINE_MAX_BYTES];
  snprintf(line, sizeof line, "W\t%llu:%llu\t%lld\t%zd\t%lld\t%s\n", (unsigned long long)st.st_dev, (unsigned long long)st.st_ino, offset, done, at, path);
  emit(line);
  errno = kept;
}

ssize_t write(int fd, const void *b, size_t n) {
  struct iovec v = {(void *)b, n};
  if (refuses(fd, &v, 1)) return -1;
  tell_answer(fd, &v, 1);
  ssize_t r = NEXT(write)(fd, b, n);
  wrote(fd, &v, 1, r, -1);
  return r;
}
ssize_t writev(int fd, const struct iovec *v, int c) {
  if (refuses(fd, v, c)) return -1;
  tell_answer(fd, v, c);
  ssize_t r = NEXT(writev)(fd, v, c);
  wrote(fd, v, c, r, -1);
  return r;
}
ssize_t sendmsg(int fd, const struct msghdr *m, int flags) {
  tell_answer(fd, m->msg_iov, (int)m->msg_iovlen);
  return NEXT(sendmsg)(fd, m, flags);
}
ssize_t send(int fd, const void *b, size_t n, int flags) {
  struct iovec v = {(void *)b, n};
  tell_answer(fd, &v, 1);
  return NEXT(send)(fd, b, n, flags);
}
ssize_t pwrite(int fd, const void *b, size_t n, off_t o) {
  struct iovec v = {(void *)b, n};
  if (refuses(fd, &v, 1)) return -1;
  ssize_t r = NEXT(pwrite)(fd, b, n, o);
  wrote(fd, &v, 1, r, (long long)o);
  return r;
}
ssize_t pwrite64(int fd, const void *b, size_t n, off64_t o) {
  struct iovec v = {(void *)b, n};
  if (refuses(fd, &v, 1)) return -1;
  ssize_t r = NEXT(pwrite64)(fd, b, n, o);
  wrote(fd, &v, 1, r, (long long)o);
  return r;
}
ssize_t pwritev(int fd, const struct iovec *v, int c, off_t o) {
  if (refuses(fd, v, c)) return -1;
  ssize_t r = NEXT(pwritev)(fd, v, c, o);
  wrote(fd, v, c, r, (long long)o);
  return r;
}
ssize_t pwritev64(int fd, const struct iovec *v, int c, off64_t o) {
  if (refuses(fd, v, c)) return -1;
  ssize_t r = NEXT(pwritev64)(fd, v, c, o);
  wrote(fd, v, c, r, (long long)o);
  return r;
}

static int synced(const char *op, int (*call)(int), int fd) {
  struct stat st;
  char path[PATH_MAX];
  if (!state || fstat(fd, &st) != 0 || path_of(fd, path) != 0) return call(fd);
  long long id = __atomic_add_fetch(&state->sync_ids, 1, __ATOMIC_SEQ_CST);
  char line[LINE_MAX_BYTES];
  snprintf(line, sizeof line, "B\t%lld\t%s\t%llu:%llu\t%s\n", id, op, (unsigned long long)st.st_dev, (unsigned long long)st.st_ino, path);
  emit(line);
  int r = call(fd);
  if (r == 0) {
    snprintf(line, sizeof line, "S\t%lld\n", id);
    emit(line);
  }
  return r;
}
int fsync(int fd) { return synced("fsync", NEXT(fsync), fd); }
int fdatasync(int fd) { return synced("fdatasync", NEXT(fdatasync), fd); }
int syncfs(int fd) { return synced("syncfs", NEXT(syncfs), fd); }

static void resized(int fd) {
  struct stat st;
  char path[PATH_MAX];
  if (!watched_file(fd, path, &st)) return;
  char line[LINE_MAX_BYTES];
  snprintf(line, sizeof line, "T\t%llu:%llu\t%lld\t%s\n", (unsigned long long)st.st_dev, (unsigned long long)st.st_ino, (long long)st.st_size, path);
  emit(line);
}
int ftruncate(int fd, off_t n) {
  int r = NEXT(ftruncate)(fd, n);
  if (r == 0) resized(fd);
  return r;
}
int ftruncate64(int fd, off64_t n) {
  int r = NEXT(ftruncate64)(fd, n);
  if (r == 0) resized(fd);
  return r;
}

static void named(char kind, int dir, const char *path) {
  if (!state) return;
  int kept = errno;
  char at[2 * PATH_MAX];
  full_path(dir, path, at);
  if (watched(at)) {
    struct stat st;
    memset(&st, 0, sizeof st);
    if (lstat(at, &st) != 0) memset(&st, 0, sizeof st);
    char line[LINE_MAX_BYTES];
    snprintf(line, sizeof line, "%c\t%llu:%llu\t%s\n", kind, (unsigned long long)st.st_dev, (unsigned long long)st.st_ino, at);
    emit(line);
  }
  errno = kept;
}
static void moved(char kind, int from_dir, const char *from, int to_dir, const char *to) {
  if (!state) return;
  int kept = errno;
  char a[2 * PATH_MAX], b[2 * PATH_MAX];
  full_path(from_dir, from, a);
  full_path(to_dir, to, b);
  if (watched(a) || watched(b)) {
    char line[4 * PATH_MAX + 16];
    snprintf(line, sizeof line, "%c\t%s\t%s\n", kind, a, b);
    emit(line);
  }
  errno = kept;
}
int rename(const char *a, const char *b) {
  int r = NEXT(rename)(a, b);
  if (r == 0) moved('R', AT_FDCWD, a, AT_FDCWD, b);
  return r;
}
int renameat(int fa, const char *a, int fb, const char *b) {
  int r = NEXT(renameat)(fa, a, fb, b);
  if (r == 0) moved('R', fa, a, fb, b);
  return r;
}
int renameat2(int fa, const char *a, int fb, const char *b, unsigned int flags) {
  int r = NEXT(renameat2)(fa, a, fb, b, flags);
  if (r == 0) moved('R', fa, a, fb, b);
  return r;
}
int link(const char *a, const char *b) {
  int r = NEXT(link)(a, b);
  if (r == 0) moved('L', AT_FDCWD, a, AT_FDCWD, b);
  return r;
}
int linkat(int fa, const char *a, int fb, const char *b, int flags) {
  int r = NEXT(linkat)(fa, a, fb, b, flags);
  if (r == 0) moved('L', fa, a, fb, b);
  return r;
}
int mkdir(const char *p, mode_t m) {
  int r = NEXT(mkdir)(p, m);
  if (r == 0) named('M', AT_FDCWD, p);
  return r;
}
int mkdirat(int d, const char *p, mode_t m) {
  int r = NEXT(mkdirat)(d, p, m);
  if (r == 0) named('M', d, p);
  return r;
}
int unlink(const char *p) {
  int r = NEXT(unlink)(p);
  if (r == 0) named('U', AT_FDCWD, p);
  return r;
}
int unlinkat(int d, const char *p, int flags) {
  int r = NEXT(unlinkat)(d, p, flags);
  if (r == 0) named('U', d, p);
  return r;
}
int rmdir(const char *p) {
  int r = NEXT(rmdir)(p);
  if (r == 0) named('U', AT_FDCWD, p);
  return r;
}
int remove(const char *p) {
  int r = NEXT(remove)(p);
  if (r == 0) named('U', AT_FDCWD, p);
  return r;
}

static int makes_a_file(int flags) { return (flags & O_CREAT) || (flags & O_TMPFILE) == O_TMPFILE; }
static int there(int dir, const char *path, int flags) {
  if (!state || !(flags & O_CREAT)) return 1;
  int kept = errno;
  int is = faccessat(dir, path, F_OK, 0) == 0;
  errno = kept;
  return is;
}
static int opened(int fd, int existed, int flags) {
  struct stat st;
  char path[PATH_MAX];
  if (fd < 0) return fd;
  if (!existed && watched_file(fd, path, &st)) named('C', AT_FDCWD, path);
  else if (existed && (flags & O_TRUNC)) resized(fd);
  return fd;
}
#define MODE_AFTER(flags)                                    \
  mode_t mode = 0;                                           \
  if (makes_a_file(flags)) {                                 \
    va_list given;                                           \
    va_start(given, flags);                                  \
    mode = (mode_t)va_arg(given, int);                       \
    va_end(given);                                           \
  }
int open(const char *p, int flags, ...) {
  MODE_AFTER(flags)
  int existed = there(AT_FDCWD, p, flags);
  return opened(NEXT(open)(p, flags, mode), existed, flags);
}
int open64(const char *p, int flags, ...) {
  MODE_AFTER(flags)
  int existed = there(AT_FDCWD, p, flags);
  return opened(NEXT(open64)(p, flags, mode), existed, flags);
}
int openat(int d, const char *p, int flags, ...) {
  MODE_AFTER(flags)
  int existed = there(d, p, flags);
  return opened(NEXT(openat)(d, p, flags, mode), existed, flags);
}
int openat64(int d, const char *p, int flags, ...) {
  MODE_AFTER(flags)
  int existed = there(d, p, flags);
  return opened(NEXT(openat64)(d, p, flags, mode), existed, flags);
}
