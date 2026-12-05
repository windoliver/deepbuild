extern void *MTLCreateSystemDefaultDevice(void);

int main(void) {
  return MTLCreateSystemDefaultDevice() == 0 ? 3 : 0;
}
