#import <Foundation/Foundation.h>
#import <Metal/Metal.h>
#include <stdatomic.h>
#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>

static NSString *const KERNEL = @"#include <metal_stdlib>\n"
  "using namespace metal;\n"
  "kernel void spin(device float *out [[buffer(0)]], constant uint &loops [[buffer(1)]], uint i [[thread_position_in_grid]]) {\n"
  "  float x = float(i & 1023u) * 0.001f;\n"
  "  for (uint k = 0; k < loops; k++) { x = fract(x * 3.7f + 0.1234f); }\n"
  "  out[i] = x;\n"
  "}\n";

static const NSUInteger THREADS = 1u << 20;
static const double BUFFER_GPU_S = 0.008;
static const long IN_FLIGHT = 4;

static _Atomic double lastTook = 0;

static uint32_t resized(uint32_t loops) {
  double took = atomic_load(&lastTook);
  double grow = took > 0 ? BUFFER_GPU_S / took : 2;
  grow = grow < 0.5 ? 0.5 : grow > 2 ? 2 : grow;
  double next = loops * grow;
  return next < 1 ? 1 : next > 1e8 ? 100000000u : (uint32_t)next;
}

static void submit(id<MTLCommandQueue> queue, id<MTLComputePipelineState> pipeline, id<MTLBuffer> out, uint32_t loops, dispatch_semaphore_t done) {
  id<MTLCommandBuffer> buffer = [queue commandBuffer];
  id<MTLComputeCommandEncoder> encoder = [buffer computeCommandEncoder];
  [encoder setComputePipelineState:pipeline];
  [encoder setBuffer:out offset:0 atIndex:0];
  [encoder setBytes:&loops length:sizeof(loops) atIndex:1];
  [encoder dispatchThreads:MTLSizeMake(THREADS, 1, 1) threadsPerThreadgroup:MTLSizeMake(pipeline.maxTotalThreadsPerThreadgroup, 1, 1)];
  [encoder endEncoding];
  [buffer addCompletedHandler:^(id<MTLCommandBuffer> finished) {
    atomic_store(&lastTook, finished.GPUEndTime - finished.GPUStartTime);
    dispatch_semaphore_signal(done);
  }];
  [buffer commit];
}

int main(int argc, char **argv) {
  @autoreleasepool {
    double duty = argc > 2 ? atof(argv[1]) : 0;
    int lifetime = argc > 2 ? atoi(argv[2]) : 0;
    if (!(duty > 0 && duty <= 1) || lifetime <= 0) {
      fprintf(stderr, "usage: gpu-neighbour <duty in (0, 1]> <lifetime s>\n");
      return 2;
    }
    alarm((unsigned)lifetime);
    id<MTLDevice> device = MTLCreateSystemDefaultDevice();
    if (!device) { fprintf(stderr, "no Metal device\n"); return 1; }
    NSError *error = nil;
    id<MTLLibrary> library = [device newLibraryWithSource:KERNEL options:nil error:&error];
    id<MTLComputePipelineState> pipeline = library ? [device newComputePipelineStateWithFunction:[library newFunctionWithName:@"spin"] error:&error] : nil;
    if (!pipeline) { fprintf(stderr, "the kernel didn't build: %s\n", error.localizedDescription.UTF8String); return 1; }
    id<MTLCommandQueue> queue = [device newCommandQueue];
    id<MTLBuffer> out = [device newBufferWithLength:THREADS * sizeof(float) options:MTLResourceStorageModePrivate];
    uint32_t loops = 64;
    long slots = duty >= 1 ? IN_FLIGHT : 1;
    dispatch_semaphore_t done = dispatch_semaphore_create(slots);
    BOOL announced = NO;
    for (;;) {
      @autoreleasepool {
        dispatch_semaphore_wait(done, DISPATCH_TIME_FOREVER);
        double took = atomic_load(&lastTook);
        if (took > 0 && !announced) {
          announced = YES;
          printf("drawing\n");
          fflush(stdout);
        }
        if (slots == 1 && took > 0) usleep((useconds_t)(took * (1 - duty) / duty * 1e6));
        loops = resized(loops);
        submit(queue, pipeline, out, loops, done);
      }
    }
  }
}
