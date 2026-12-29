import CoreGraphics
import Foundation
import ImageIO

// A cold simulator can still show a white launch screen after simctl
// returns. Look for the default wallpaper and icons in the captured image.
let url = URL(fileURLWithPath: CommandLine.arguments[1])
guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
      let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else { exit(1) }
let size = 128
var samples = [UInt8](repeating: 0, count: size * size * 4)
samples.withUnsafeMutableBytes { (bytes: UnsafeMutableRawBufferPointer) in
    guard let context = CGContext(
        data: bytes.baseAddress, width: size, height: size, bitsPerComponent: 8,
        bytesPerRow: size * 4, space: CGColorSpaceCreateDeviceRGB(),
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue | CGBitmapInfo.byteOrder32Big.rawValue
    ) else { exit(1) }
    context.draw(image, in: CGRect(x: 0, y: 0, width: CGFloat(size), height: CGFloat(size)))
}
var blue = 0, pink = 0, white = 0
for i in stride(from: 0, to: samples.count, by: 4) {
    let r = samples[i], g = samples[i + 1], b = samples[i + 2]
    if r < 80 && g < 120 && b > 140 { blue += 1 }
    if r > 170 && g < 110 && b > 75 { pink += 1 }
    if min(r, g, b) > 215 { white += 1 }
}
print("Home Screen samples", blue, pink, white)
exit(blue > 600 && pink > 200 && white > 400 ? 0 : 1)
