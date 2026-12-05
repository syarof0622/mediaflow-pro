import Cocoa

let outPath = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "AppIcon-1024.png"
let size: CGFloat = 1024
let pad: CGFloat = 96
let radius: CGFloat = 192

let rep = NSBitmapImageRep(
    bitmapDataPlanes: nil,
    pixelsWide: Int(size),
    pixelsHigh: Int(size),
    bitsPerSample: 8,
    samplesPerPixel: 4,
    hasAlpha: true,
    isPlanar: false,
    colorSpaceName: .deviceRGB,
    bytesPerRow: 0,
    bitsPerPixel: 0
)!

NSGraphicsContext.saveGraphicsState()
let ctx = NSGraphicsContext(bitmapImageRep: rep)!
NSGraphicsContext.current = ctx
let cg = ctx.cgContext

// Clear background
cg.clear(CGRect(x: 0, y: 0, width: size, height: size))

// Rounded squircle rect
let rect = CGRect(x: pad, y: pad, width: size - pad * 2, height: size - pad * 2)
let roundedPath = CGPath(roundedRect: rect, cornerWidth: radius, cornerHeight: radius, transform: nil)

// Subtle outer shadow
cg.saveGState()
cg.setShadow(offset: CGSize(width: 0, height: -18), blur: 36, color: NSColor(red: 0.06, green: 0.09, blue: 0.16, alpha: 0.25).cgColor)
cg.addPath(roundedPath)
cg.setFillColor(NSColor.black.cgColor)
cg.fillPath()
cg.restoreGState()

// Clip to squircle and draw 3-stop diagonal gradient (#6366F1 -> #EC4899 @ 55% -> #F59E0B)
cg.saveGState()
cg.addPath(roundedPath)
cg.clip()

let colorSpace = CGColorSpaceCreateDeviceRGB()
let colors: [CGColor] = [
    NSColor(red: 0x63/255.0, green: 0x66/255.0, blue: 0xF1/255.0, alpha: 1).cgColor,
    NSColor(red: 0xEC/255.0, green: 0x48/255.0, blue: 0x99/255.0, alpha: 1).cgColor,
    NSColor(red: 0xF5/255.0, green: 0x9E/255.0, blue: 0x0B/255.0, alpha: 1).cgColor
]
let locations: [CGFloat] = [0.0, 0.55, 1.0]
let gradient = CGGradient(colorsSpace: colorSpace, colors: colors as CFArray, locations: locations)!
cg.drawLinearGradient(
    gradient,
    start: CGPoint(x: rect.minX, y: rect.maxY),
    end: CGPoint(x: rect.maxX, y: rect.minY),
    options: []
)

// Subtle inner highlight border
let innerRect = rect.insetBy(dx: 5, dy: 5)
let innerPath = CGPath(roundedRect: innerRect, cornerWidth: radius - 4, cornerHeight: radius - 4, transform: nil)
cg.addPath(innerPath)
cg.setStrokeColor(NSColor(white: 1.0, alpha: 0.24).cgColor)
cg.setLineWidth(8)
cg.strokePath()
cg.restoreGState()

// Crisp white Lucide Zap glyph (note CoreGraphics Y is bottom-up, so flip Y from 24x24 top-down)
let scale: CGFloat = 21.5
let ox = (size - 24 * scale) / 2.0
let oy = (size - 24 * scale) / 2.0
func pt(_ x: CGFloat, _ y: CGFloat) -> CGPoint {
    CGPoint(x: ox + x * scale, y: oy + (24.0 - y) * scale)
}

let zap = CGMutablePath()
zap.move(to: pt(13.0, 2.2))
zap.addLine(to: pt(3.8, 13.8))
zap.addLine(to: pt(11.8, 13.8))
zap.addLine(to: pt(10.6, 21.8))
zap.addLine(to: pt(20.2, 10.2))
zap.addLine(to: pt(12.2, 10.2))
zap.closeSubpath()

cg.saveGState()
cg.setShadow(offset: CGSize(width: 0, height: -10), blur: 20, color: NSColor(red: 0.06, green: 0.09, blue: 0.16, alpha: 0.22).cgColor)
cg.addPath(zap)
cg.setFillColor(NSColor.white.cgColor)
cg.fillPath()
cg.restoreGState()

NSGraphicsContext.restoreGraphicsState()

let pngData = rep.representation(using: .png, properties: [:])!
try! pngData.write(to: URL(fileURLWithPath: outPath))
print("Generated \(outPath)")
