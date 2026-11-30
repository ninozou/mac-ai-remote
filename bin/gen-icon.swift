import Cocoa

let size: CGFloat = 1024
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

// Outer macOS icon canvas margin (Apple HIG safe area)
let inset: CGFloat = 92
let cardRect = CGRect(x: inset, y: inset, width: size - inset * 2, height: size - inset * 2)
let radius: CGFloat = 190

// Drop shadow
cg.saveGState()
cg.setShadow(offset: CGSize(width: 0, height: -22), blur: 48, color: NSColor(white: 0, alpha: 0.45).cgColor)
let outerPath = NSBezierPath(roundedRect: cardRect, xRadius: radius, yRadius: radius)
NSColor(calibratedRed: 0.09, green: 0.10, blue: 0.12, alpha: 1).setFill()
outerPath.fill()
cg.restoreGState()

// Anodized matte obsidian chassis gradient
cg.saveGState()
outerPath.addClip()
let bgColors = [
    NSColor(calibratedRed: 0.18, green: 0.19, blue: 0.23, alpha: 1).cgColor,
    NSColor(calibratedRed: 0.08, green: 0.09, blue: 0.11, alpha: 1).cgColor
] as CFArray
let bgGrad = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: bgColors, locations: [0, 1])!
cg.drawLinearGradient(bgGrad, start: CGPoint(x: size/2, y: cardRect.maxY), end: CGPoint(x: size/2, y: cardRect.minY), options: [])

// Subtle top rim highlight
let rimPath = NSBezierPath(roundedRect: cardRect.insetBy(dx: 3, dy: 3), xRadius: radius - 3, yRadius: radius - 3)
rimPath.lineWidth = 6
NSColor(white: 1, alpha: 0.12).setStroke()
rimPath.stroke()

// Top status LED (emerald green)
let ledCenter = CGPoint(x: cardRect.minX + 125, y: cardRect.maxY - 122)
cg.saveGState()
cg.setShadow(offset: .zero, blur: 24, color: NSColor(calibratedRed: 0.13, green: 0.78, blue: 0.37, alpha: 0.95).cgColor)
NSColor(calibratedRed: 0.18, green: 0.85, blue: 0.45, alpha: 1).setFill()
NSBezierPath(ovalIn: CGRect(x: ledCenter.x - 20, y: ledCenter.y - 20, width: 40, height: 40)).fill()
cg.restoreGState()

// Top-right 4 channel micro-bars
for i in 0..<4 {
    let bx = cardRect.maxX - 280 + CGFloat(i) * 48
    let by = cardRect.maxY - 134
    let barRect = CGRect(x: bx, y: by, width: 32, height: 22)
    let barPath = NSBezierPath(roundedRect: barRect, xRadius: 8, yRadius: 8)
    if i == 0 {
        NSColor(calibratedRed: 1.0, green: 0.36, blue: 0.15, alpha: 1).setFill()
    } else {
        NSColor(white: 1, alpha: 0.14).setFill()
    }
    barPath.fill()
}

// Recessed D-pad outer ring
let dpadCenter = CGPoint(x: size / 2, y: size / 2 - 42)
let dpadRadius: CGFloat = 248
let dpadRect = CGRect(x: dpadCenter.x - dpadRadius, y: dpadCenter.y - dpadRadius, width: dpadRadius * 2, height: dpadRadius * 2)

let wellPath = NSBezierPath(ovalIn: dpadRect)
NSColor(calibratedRed: 0.05, green: 0.06, blue: 0.075, alpha: 1).setFill()
wellPath.fill()

let ringGradColors = [
    NSColor(calibratedRed: 0.19, green: 0.21, blue: 0.25, alpha: 1).cgColor,
    NSColor(calibratedRed: 0.10, green: 0.11, blue: 0.14, alpha: 1).cgColor
] as CFArray
let ringGrad = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: ringGradColors, locations: [0, 1])!
cg.saveGState()
let innerWheel = NSBezierPath(ovalIn: dpadRect.insetBy(dx: 16, dy: 16))
innerWheel.addClip()
cg.drawLinearGradient(ringGrad, start: CGPoint(x: dpadCenter.x, y: dpadRect.maxY), end: CGPoint(x: dpadCenter.x, y: dpadRect.minY), options: [])
cg.restoreGState()

innerWheel.lineWidth = 4
NSColor(white: 1, alpha: 0.10).setStroke()
innerWheel.stroke()

// 4 directional dots on D-pad
NSColor(white: 0.72, alpha: 0.85).setFill()
let dotOffset: CGFloat = 172
let dotR: CGFloat = 14
let dots = [
    CGPoint(x: dpadCenter.x, y: dpadCenter.y + dotOffset),
    CGPoint(x: dpadCenter.x, y: dpadCenter.y - dotOffset),
    CGPoint(x: dpadCenter.x - dotOffset, y: dpadCenter.y),
    CGPoint(x: dpadCenter.x + dotOffset, y: dpadCenter.y),
]
for p in dots {
    NSBezierPath(ovalIn: CGRect(x: p.x - dotR, y: p.y - dotR, width: dotR * 2, height: dotR * 2)).fill()
}

// Iconic Teenage Engineering orange center button
let centerR: CGFloat = 104
let centerRect = CGRect(x: dpadCenter.x - centerR, y: dpadCenter.y - centerR, width: centerR * 2, height: centerR * 2)
cg.saveGState()
cg.setShadow(offset: CGSize(width: 0, height: -10), blur: 28, color: NSColor(calibratedRed: 1.0, green: 0.35, blue: 0.14, alpha: 0.55).cgColor)
let centerPath = NSBezierPath(ovalIn: centerRect)
let orangeColors = [
    NSColor(calibratedRed: 1.0, green: 0.48, blue: 0.28, alpha: 1).cgColor,
    NSColor(calibratedRed: 0.96, green: 0.31, blue: 0.12, alpha: 1).cgColor
] as CFArray
let orangeGrad = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: orangeColors, locations: [0, 1])!
centerPath.addClip()
cg.drawLinearGradient(orangeGrad, start: CGPoint(x: dpadCenter.x, y: centerRect.maxY), end: CGPoint(x: dpadCenter.x, y: centerRect.minY), options: [])
cg.restoreGState()

let centerRim = NSBezierPath(ovalIn: centerRect.insetBy(dx: 2, dy: 2))
centerRim.lineWidth = 4
NSColor(white: 1, alpha: 0.25).setStroke()
centerRim.stroke()

cg.restoreGState()
NSGraphicsContext.restoreGraphicsState()

let outPath = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "icon_1024.png"
let pngData = rep.representation(using: .png, properties: [:])!
try! pngData.write(to: URL(fileURLWithPath: outPath))
print("Icon generated at \(outPath)")
