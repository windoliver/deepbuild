import AppKit
import Foundation

let spec = try! JSONSerialization.jsonObject(with: Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1]))) as! [String: Any]
let W = spec["width"] as! Int, H = spec["height"] as! Int
let space = CGColorSpace(name: CGColorSpace.sRGB)!
var cache: [String: CGImage] = [:]

func image(_ path: String) -> CGImage {
    if let held = cache[path] { return held }
    let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil)!
    let read = CGImageSourceCreateImageAtIndex(source, 0, nil)!
    if cache.count > 48 { cache.removeAll() }
    cache[path] = read
    return read
}

func color(_ v: Any?) -> NSColor {
    let c = (v as? [Double]) ?? [0.12, 0.12, 0.13]
    return NSColor(srgbRed: c[0], green: c[1], blue: c[2], alpha: 1)
}

for frame in spec["frames"] as! [[String: Any]] {
    let ctx = CGContext(data: nil, width: W, height: H, bitsPerComponent: 8, bytesPerRow: 0, space: space,
                        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    ctx.setFillColor(color(spec["ground"]).cgColor)
    ctx.fill(CGRect(x: 0, y: 0, width: W, height: H))
    ctx.interpolationQuality = .high
    NSGraphicsContext.current = NSGraphicsContext(cgContext: ctx, flipped: false)
    for item in frame["items"] as! [[String: Any]] {
        let x = item["x"] as! Double, y = item["y"] as! Double
        if let path = item["img"] as? String {
            var picture = image(path)
            if let c = item["crop"] as? [Double] {
                picture = picture.cropping(to: CGRect(x: c[0], y: c[1], width: c[2], height: c[3]))!
            }
            let w = item["w"] as! Double, h = item["h"] as! Double
            ctx.draw(picture, in: CGRect(x: x, y: Double(H) - y - h, width: w, height: h))
        } else if let words = item["text"] as? String {
            let size = item["size"] as? Double ?? 14
            let weight: NSFont.Weight = (item["bold"] as? Bool ?? false) ? .semibold : .regular
            let font: NSFont = (item["mono"] as? Bool ?? false)
                ? .monospacedDigitSystemFont(ofSize: size, weight: weight) : .systemFont(ofSize: size, weight: weight)
            (words as NSString).draw(at: NSPoint(x: x, y: Double(H) - y - size * 1.2),
                                     withAttributes: [.font: font, .foregroundColor: color(item["color"])])
        } else {
            let w = item["w"] as! Double, h = item["h"] as! Double
            ctx.setFillColor(color(item["fill"]).cgColor)
            ctx.fill(CGRect(x: x, y: Double(H) - y - h, width: w, height: h))
        }
    }
    let rep = NSBitmapImageRep(cgImage: ctx.makeImage()!)
    try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: frame["out"] as! String))
}
