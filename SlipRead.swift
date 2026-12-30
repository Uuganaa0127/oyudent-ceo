// Read one temporary file locally. Only the extracted text goes to standard output.
import AppKit
import ImageIO
import PDFKit
import Vision

let longestSide = 2400
let pageLimit = 4
let charLimit = 12000

func picture(_ url: URL) -> CGImage? {
    guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
          let props = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
          let w = props[kCGImagePropertyPixelWidth] as? Int,
          let h = props[kCGImagePropertyPixelHeight] as? Int,
          w > 0, h > 0, w <= 20000, h <= 20000, w * h <= 48000000 else { return nil }
    let options: [CFString: Any] = [
        kCGImageSourceCreateThumbnailFromImageAlways: true,
        kCGImageSourceCreateThumbnailWithTransform: true,
        kCGImageSourceThumbnailMaxPixelSize: longestSide
    ]
    return CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary)
}

func recognize(_ image: CGImage) -> String {
    guard #available(macOS 10.15, *) else { return "" }
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = false
    if #available(macOS 13.0, *) {
        let available = (try? request.supportedRecognitionLanguages()) ?? []
        let choices = ["mn-MN", "ru-RU", "en-US"].filter { available.contains($0) }
        if !choices.isEmpty { request.recognitionLanguages = choices }
        request.automaticallyDetectsLanguage = true
    }
    do {
        try VNImageRequestHandler(cgImage: image, options: [:]).perform([request])
        let lines = request.results?.compactMap { $0.topCandidates(1).first?.string } ?? []
        return lines.joined(separator: "\n")
    } catch {
        return ""
    }
}

func pageText(_ page: PDFPage) -> String {
    let embedded = (page.string ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    if !embedded.isEmpty { return embedded }
    let box = page.bounds(for: .cropBox)
    guard box.width.isFinite, box.height.isFinite, box.width > 0, box.height > 0 else { return "" }
    let scale = CGFloat(longestSide) / max(box.width, box.height)
    let size = NSSize(width: max(1, box.width * scale), height: max(1, box.height * scale))
    let preview = page.thumbnail(of: size, for: .cropBox)
    guard let image = preview.cgImage(forProposedRect: nil, context: nil, hints: nil) else { return "" }
    return recognize(image)
}

func emit(_ text: String) {
    if !text.isEmpty { print(String(text.prefix(charLimit))) }
}

guard CommandLine.arguments.count == 2 else { exit(1) }
let url = URL(fileURLWithPath: CommandLine.arguments[1])
if url.pathExtension == "pdf" {
    guard let pdf = PDFDocument(url: url), !pdf.isLocked else { exit(1) }
    for index in 0..<min(pageLimit, pdf.pageCount) {
        if index > 0 { print("\u{000c}", terminator: "") }
        autoreleasepool {
            if let page = pdf.page(at: index) { emit(pageText(page)) }
        }
    }
} else if let image = picture(url) {
    emit(recognize(image))
}
