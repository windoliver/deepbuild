import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

let args = CommandLine.arguments
guard args.count == 5, let pageNumber = Int(args[2]), let dpi = Double(args[3]) else {
    FileHandle.standardError.write("usage: rasterize-pdf <in.pdf> <page> <dpi> <out.png>\n".data(using: .utf8)!)
    exit(2)
}
guard let document = CGPDFDocument(URL(fileURLWithPath: args[1]) as CFURL), let page = document.page(at: pageNumber) else {
    FileHandle.standardError.write("cannot open page \(pageNumber) of \(args[1])\n".data(using: .utf8)!)
    exit(3)
}
let box = page.getBoxRect(.mediaBox)
let scale = dpi / 72.0
let width = Int((box.width * scale).rounded())
let height = Int((box.height * scale).rounded())
guard let space = CGColorSpace(name: CGColorSpace.sRGB),
      let context = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0, space: space, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else {
    FileHandle.standardError.write("cannot make a \(width) x \(height) context\n".data(using: .utf8)!)
    exit(4)
}
context.setFillColor(CGColor(srgbRed: 1, green: 1, blue: 1, alpha: 1))
context.fill(CGRect(x: 0, y: 0, width: width, height: height))
context.scaleBy(x: CGFloat(width) / box.width, y: CGFloat(height) / box.height)
context.translateBy(x: -box.origin.x, y: -box.origin.y)
context.drawPDFPage(page)
guard let image = context.makeImage(),
      let destination = CGImageDestinationCreateWithURL(URL(fileURLWithPath: args[4]) as CFURL, UTType.png.identifier as CFString, 1, nil) else {
    FileHandle.standardError.write("cannot write \(args[4])\n".data(using: .utf8)!)
    exit(5)
}
CGImageDestinationAddImage(destination, image, nil)
guard CGImageDestinationFinalize(destination) else {
    FileHandle.standardError.write("cannot finish \(args[4])\n".data(using: .utf8)!)
    exit(6)
}
print("\(width) \(height)")
