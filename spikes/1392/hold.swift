import AppKit
import Metal
import QuartzCore

let kernel = """
#include <metal_stdlib>
using namespace metal;

kernel void hold(device float *sums [[buffer(0)]],
                 constant uint &turns [[buffer(1)]],
                 uint2 at [[thread_position_in_grid]]) {
    float x = float(at.x);
    for (uint i = 0; i < turns; i++) {
        x = fma(x, 0.99999994f, 0.5f);
    }
    sums[(at.y * 1024 + at.x) & 1023] = x;
}
"""

let tileSide = 1024
let groupSide = 8
let firstHold = 0.25
let confirmations = 2
let narrowings = 4

struct Held: Codable {
    let asked_ms: Double
    let gpu_ms: Double
    let wall_ms: Double
    let survived: Bool
    let error: String?
    let window_frames: Int
    let longest_frame_gap_ms: Double
}

struct Reading: Codable {
    let chip: String
    let system: String
    let window: Bool
    let beside: Bool
    let longest_ms: Double
    let shortest_failed_ms: Double?
    let cap_ms: Double
    let holds: [Held]
}

func stop(_ why: String) -> Never {
    FileHandle.standardError.write(Data("BLOCKED: \(why)\n".utf8))
    exit(1)
}

final class Holder {
    let queue: MTLCommandQueue
    let pipeline: MTLComputePipelineState
    let sums: MTLBuffer
    var secondsPerTurn = 0.0

    init(_ device: MTLDevice) throws {
        let library = try device.makeLibrary(source: kernel, options: nil)
        pipeline = try device.makeComputePipelineState(function: library.makeFunction(name: "hold")!)
        queue = device.makeCommandQueue()!
        sums = device.makeBuffer(length: 4096, options: .storageModePrivate)!
        var turns: UInt32 = 1000
        while true {
            let gpu = submit(turns).gpu
            secondsPerTurn = gpu / Double(turns)
            if gpu > 0.05 { break }
            turns *= 2
        }
    }

    func submit(_ turns: UInt32) -> (gpu: Double, wall: Double, error: String?) {
        var turns = turns
        let buffer = queue.makeCommandBuffer()!
        let encoder = buffer.makeComputeCommandEncoder()!
        encoder.setComputePipelineState(pipeline)
        encoder.setBuffer(sums, offset: 0, index: 0)
        encoder.setBytes(&turns, length: 4, index: 1)
        encoder.dispatchThreads(
            MTLSize(width: tileSide, height: tileSide, depth: 1),
            threadsPerThreadgroup: MTLSize(width: groupSide, height: groupSide, depth: 1))
        encoder.endEncoding()
        let started = CACurrentMediaTime()
        buffer.commit()
        buffer.waitUntilCompleted()
        let wall = CACurrentMediaTime() - started
        let failed = buffer.status != .completed
        let why = failed ? buffer.error?.localizedDescription ?? "status \(buffer.status.rawValue)" : nil
        return (buffer.gpuEndTime - buffer.gpuStartTime, wall, why)
    }

    func hold(_ seconds: Double) -> (gpu: Double, wall: Double, error: String?) {
        let turns = UInt32(min(max(seconds / secondsPerTurn, 1), Double(UInt32.max)))
        let ran = submit(turns)
        if ran.error == nil { secondsPerTurn = ran.gpu / Double(turns) }
        return ran
    }
}

final class Screen: NSObject {
    let window: NSWindow
    let layer = CAMetalLayer()
    let queue: MTLCommandQueue
    let lock = NSLock()
    var link: CADisplayLink?
    var presented: [Double] = []
    var tick = 0.0

    init(_ device: MTLDevice) {
        queue = device.makeCommandQueue()!
        window = NSWindow(
            contentRect: NSRect(x: 80, y: 80, width: 480, height: 270),
            styleMask: [.titled], backing: .buffered, defer: false)
        super.init()
        window.title = "Spike 1392: the GPU is held while this window draws"
        layer.device = device
        layer.pixelFormat = .bgra8Unorm
        let view = NSView(frame: window.contentRect(forFrameRect: window.frame))
        view.wantsLayer = true
        view.layer = layer
        window.contentView = view
        window.level = .floating
        window.orderFrontRegardless()
        link = view.displayLink(target: self, selector: #selector(draw))
        link?.add(to: .main, forMode: .common)
    }

    var visible: Bool {
        DispatchQueue.main.sync { window.occlusionState.contains(.visible) }
    }

    @objc func draw() {
        guard let drawable = layer.nextDrawable(), let buffer = queue.makeCommandBuffer() else { return }
        tick += 0.02
        let pass = MTLRenderPassDescriptor()
        pass.colorAttachments[0].texture = drawable.texture
        pass.colorAttachments[0].loadAction = .clear
        pass.colorAttachments[0].storeAction = .store
        pass.colorAttachments[0].clearColor = MTLClearColor(
            red: 0.5 + 0.5 * sin(tick), green: 0.4, blue: 0.5, alpha: 1)
        buffer.makeRenderCommandEncoder(descriptor: pass)?.endEncoding()
        drawable.addPresentedHandler { [weak self] shown in
            guard let self, shown.presentedTime > 0 else { return }
            self.lock.withLock { self.presented.append(shown.presentedTime) }
        }
        buffer.present(drawable)
        buffer.commit()
    }

    func frames(from start: Double, to end: Double) -> (count: Int, longestGap: Double) {
        let shown = lock.withLock { presented.filter { $0 >= start && $0 <= end }.sorted() }
        let edges = [start] + shown + [end]
        return (shown.count, zip(edges.dropFirst(), edges).map(-).max() ?? 0)
    }
}

func chip() -> String {
    var size = 0
    sysctlbyname("machdep.cpu.brand_string", nil, &size, nil, 0)
    var bytes = [CChar](repeating: 0, count: size)
    sysctlbyname("machdep.cpu.brand_string", &bytes, &size, nil, 0)
    return String(cString: bytes)
}

func read(_ holder: Holder, _ screen: Screen, cap: Double, beside: Bool) -> Reading {
    var holds: [Held] = []
    var window = true
    func survives(_ seconds: Double) -> Bool {
        let visible = screen.visible
        let started = CACurrentMediaTime()
        let (gpu, wall, error) = holder.hold(seconds)
        Thread.sleep(forTimeInterval: 0.25)
        let shown = screen.frames(from: started, to: started + wall)
        window = window && visible && screen.visible
        holds.append(Held(
            asked_ms: seconds * 1e3, gpu_ms: gpu * 1e3, wall_ms: wall * 1e3, survived: error == nil,
            error: error, window_frames: shown.count, longest_frame_gap_ms: shown.longestGap * 1e3))
        return error == nil
    }
    var longest = 0.0
    var failed: Double?
    var next = min(firstHold, cap)
    while failed == nil && longest < cap {
        if survives(next) { longest = next } else { failed = next }
        next = min(next * 2, cap)
    }
    for _ in 0..<(failed == nil ? 0 : narrowings) {
        let middle = (longest + failed!) / 2
        if survives(middle) { longest = middle } else { failed = middle }
    }
    var confirmed = 0
    while confirmed < confirmations && longest > 0.01 {
        if survives(longest) {
            confirmed += 1
        } else {
            (failed, longest, confirmed) = (longest, longest * 0.8, 0)
        }
    }
    let kept = holds.filter { $0.survived && $0.asked_ms <= longest * 1e3 + 0.001 }
    return Reading(
        chip: chip(), system: ProcessInfo.processInfo.operatingSystemVersionString, window: window,
        beside: beside, longest_ms: kept.map(\.gpu_ms).max() ?? 0,
        shortest_failed_ms: failed.map { $0 * 1e3 }, cap_ms: cap * 1e3, holds: holds)
}

let arguments = Array(CommandLine.arguments.dropFirst())
guard let device = MTLCreateSystemDefaultDevice() else { stop("this Mac has no Metal device") }
let holder = try Holder(device)

if arguments.first == "draw" {
    while getppid() != 1 { _ = holder.hold(0.03) }
    exit(0)
}

func value(_ name: String) -> Double? {
    arguments.firstIndex(of: name).flatMap { Double(arguments[$0 + 1]) }
}

let beside = arguments.contains("--beside")
let cap = value("--longest") ?? 32
let application = NSApplication.shared
application.setActivationPolicy(.accessory)
let screen = Screen(device)

Thread.detachNewThread {
    Thread.sleep(forTimeInterval: 1)
    if !screen.visible { stop("the window is not on screen: unlock the Mac and wake its display") }
    let other = Process()
    if beside {
        other.executableURL = Bundle.main.executableURL
        other.arguments = ["draw"]
        try! other.run()
        Thread.sleep(forTimeInterval: 1)
    }
    let reading = read(holder, screen, cap: cap, beside: beside)
    if beside { other.terminate() }
    let encoder = JSONEncoder()
    encoder.outputFormatting = [.sortedKeys]
    print(String(decoding: try! encoder.encode(reading), as: UTF8.self))
    exit(0)
}
application.run()
