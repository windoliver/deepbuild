import AppKit
import Foundation
import GameController

struct Sweep {
    var started = Date()
    var seconds = 0.0
    var events = 0
    var gameController = [0.0, 0.0]
    var accelerated = [0.0, 0.0]

    var json: [String: Any] {
        ["seconds": seconds, "events": events, "game_controller": gameController, "accelerated": accelerated]
    }
}

enum Stage: Int {
    case readySlow, slow, readyFast, fast, done
}

func run(_ command: String, _ args: [String]) -> String {
    let p = Process()
    p.executableURL = URL(fileURLWithPath: command)
    p.arguments = args
    let out = Pipe()
    p.standardOutput = out
    p.standardError = Pipe()
    try? p.run()
    p.waitUntilExit()
    let data = out.fileHandleForReading.readDataToEndOfFile()
    return String(data: data, encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
}

func lengthOf(_ p: [Double]) -> Double { (p[0] * p[0] + p[1] * p[1]).squareRoot() }

func verdict(_ slow: Sweep, _ fast: Sweep) -> String {
    let (a, b) = (lengthOf(slow.gameController), lengthOf(fast.gameController))
    return a > 0 && b > 0 && abs(a - b) <= 0.02 * max(a, b) ? "yes" : "no"
}

final class Spike: NSObject, NSApplicationDelegate {
    let out: URL
    var window: NSWindow!
    var label: NSTextField!
    var stage = Stage.readySlow
    var slow = Sweep()
    var fast = Sweep()
    var mice: [String] = []

    init(out: URL) { self.out = out }

    var recording: Bool { stage == .slow || stage == .fast }

    func add(gameController dx: Double, _ dy: Double) {
        switch stage {
        case .slow: slow.gameController[0] += dx; slow.gameController[1] += dy
        case .fast: fast.gameController[0] += dx; fast.gameController[1] += dy
        default: break
        }
    }

    func add(accelerated e: NSEvent) {
        switch stage {
        case .slow: slow.accelerated[0] += e.deltaX; slow.accelerated[1] += e.deltaY; slow.events += 1
        case .fast: fast.accelerated[0] += e.deltaX; fast.accelerated[1] += e.deltaY; fast.events += 1
        default: break
        }
    }

    func watch(_ mouse: GCMouse) {
        let name = mouse.vendorName ?? mouse.productCategory
        if !mice.contains(name) { mice.append(name) }
        mouse.mouseInput?.mouseMovedHandler = { [weak self] _, dx, dy in
            DispatchQueue.main.async { self?.add(gameController: Double(dx), Double(dy)) }
        }
        say()
    }

    func say() {
        let read = mice.isEmpty ? "No mouse the Game Controller framework reads yet: connect a mouse and move it." : "Reading: \(mice.joined(separator: ", "))."
        let steps: [Stage: String] = [
            .readySlow: "Put the mouse at your left mark, then press Space and sweep slowly to the right mark (about 4 s).",
            .slow: "Sweeping slowly… press Space at the right mark.",
            .readyFast: "Put the mouse back at the left mark, then press Space and sweep fast to the right mark (under 1 s).",
            .fast: "Sweeping fast… press Space at the right mark.",
            .done: "Done.",
        ]
        label.stringValue = "\(read)\n\n\(steps[stage] ?? "")"
    }

    func space() {
        let now = Date()
        switch stage {
        case .readySlow: slow = Sweep(started: now); stage = .slow
        case .slow: slow.seconds = now.timeIntervalSince(slow.started); stage = .readyFast
        case .readyFast: fast = Sweep(started: now); stage = .fast
        case .fast: fast.seconds = now.timeIntervalSince(fast.started); stage = .done; write()
        case .done: break
        }
        say()
    }

    func write() {
        let date = ISO8601DateFormatter().string(from: Date())
        let build = "\(run("/usr/bin/sw_vers", ["-productVersion"])) (\(run("/usr/bin/sw_vers", ["-buildVersion"])))"
        let record: [String: Any] = [
            "issue": 302,
            "date": date,
            "base_commit": run("/usr/bin/git", ["rev-parse", "HEAD"]),
            "host": [
                "model": run("/usr/sbin/sysctl", ["-n", "hw.model"]),
                "chip": run("/usr/sbin/sysctl", ["-n", "machdep.cpu.brand_string"]),
                "os": "macOS",
                "os_build": build,
            ],
            "mice": mice,
            "sweeps": ["slow": slow.json, "fast": fast.json],
            "verdict": verdict(slow, fast),
        ]
        if let data = try? JSONSerialization.data(withJSONObject: record, options: [.prettyPrinted, .sortedKeys]) {
            try? (String(data: data, encoding: .utf8)! + "\n").write(to: out, atomically: true, encoding: .utf8)
        }
        print("wrote \(out.path): verdict \(verdict(slow, fast)); Game Controller sums \(slow.gameController) slow, \(fast.gameController) fast; accelerated \(slow.accelerated) slow, \(fast.accelerated) fast")
        NSApp.terminate(nil)
    }

    func applicationDidFinishLaunching(_ note: Notification) {
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1100, height: 260), styleMask: [.titled, .closable], backing: .buffered, defer: false)
        window.title = "Look spike #302"
        window.acceptsMouseMovedEvents = true
        label = NSTextField(wrappingLabelWithString: "")
        label.font = NSFont.systemFont(ofSize: 18)
        label.frame = NSRect(x: 24, y: 24, width: 1052, height: 212)
        window.contentView?.addSubview(label)
        window.center()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        NSEvent.addLocalMonitorForEvents(matching: [.mouseMoved, .leftMouseDragged, .keyDown]) { [weak self] e in
            guard let self else { return e }
            if e.type == .keyDown {
                if e.keyCode == 49 { self.space() }
                return nil
            }
            if self.recording { self.add(accelerated: e) }
            return e
        }
        NotificationCenter.default.addObserver(forName: .GCMouseDidConnect, object: nil, queue: .main) { [weak self] n in
            if let mouse = n.object as? GCMouse { self?.watch(mouse) }
        }
        GCMouse.mice().forEach(watch)
        say()
    }
}

let out = URL(fileURLWithPath: CommandLine.arguments.dropFirst().first ?? "spikes/302/record.json")
let app = NSApplication.shared
app.setActivationPolicy(.regular)
let spike = Spike(out: out)
app.delegate = spike
app.run()
