// Draw the existing public/favicon.svg mark in the macOS icon grid.
import AppKit
let folder = URL(fileURLWithPath: CommandLine.arguments[1])
for size in [16, 32, 128, 256, 512] {
    for scale in 1...2 {
        let side = size * scale
        let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: side, pixelsHigh: side, bitsPerSample: 8,
            samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
        let ctx = NSGraphicsContext(bitmapImageRep: rep)!
        NSGraphicsContext.current = ctx
        let c = ctx.cgContext
        c.scaleBy(x: CGFloat(side)/48, y: CGFloat(side)/48)
        c.addPath(CGPath(roundedRect: CGRect(x:4,y:4,width:40,height:40), cornerWidth:10, cornerHeight:10, transform:nil))
        c.clip()
        c.drawLinearGradient(CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(),
            colors: [CGColor(red:0.04,green:0.66,blue:0.58,alpha:1), CGColor(red:0.015,green:0.32,blue:0.33,alpha:1)] as CFArray,
            locations:[0,1])!, start:CGPoint(x:10,y:44), end:CGPoint(x:40,y:4), options:[])
        c.setStrokeColor(NSColor.white.cgColor)
        c.setLineWidth(4.8)
        c.setLineCap(.round)
        for (x,y) in [(15,24),(24,34),(33,29)] {
            c.move(to: CGPoint(x:x,y:17))
            c.addLine(to:CGPoint(x:x,y:y))
            c.strokePath()
        }
        ctx.flushGraphics()
        let name = "icon_\(size)x\(size)" + (scale == 2 ? "@2x" : "") + ".png"
        try rep.representation(using: .png, properties: [:])!.write(to:folder.appendingPathComponent(name))
    }
}
