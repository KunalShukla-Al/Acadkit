// Text out of a study file, using only what macOS ships with.
//
//   extract-text <file> [ocr-pages]   →   {"pages": ["…", …], "ocr": [false, true, …], "skipped": 0}
//
// PDFs read their text layer page by page; a page with next to no text is
// a scan, so it is rendered and read with Vision's OCR instead. A page with
// only a little text (under 200 characters) is read both ways and the
// longer reading kept: scans saved by document sites carry a watermark in
// their text layer, which used to pass for the page's text. Photos of
// papers (jpg, png, heic) go straight to OCR, and Word files through
// AppKit's own reader. OCR is the slow part, so a PDF reads at most
// `ocr-pages` pages that way, spread over the whole document so its last
// chapter is read as well as its first; `skipped` counts the scanned pages
// left unread. Nothing here installs anything or leaves the Mac:
// PDFKit, Vision and AppKit are part of the OS, and the Swift compiler
// comes with the Command Line Tools.
//
// scripts/sync-study-folder.mjs compiles this once into
// ~/Library/Caches/AcadKit/ and calls the binary per file.

import AppKit
import Foundation
import PDFKit
import Vision

/// Below this many non-space characters a PDF page is treated as a scan.
let scanThreshold = 30
/// Below this many, a page's text layer may be only a watermark over a scan ("lOMoARcPSD|…" from a
/// document site, a page number): the page is read with OCR as well and the longer reading kept.
let sparseLayer = 200

func recognise(_ image: CGImage) -> String {
  let request = VNRecognizeTextRequest()
  request.recognitionLevel = .accurate
  request.usesLanguageCorrection = true
  let handler = VNImageRequestHandler(cgImage: image, options: [:])
  do { try handler.perform([request]) } catch { return "" }
  let lines = (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }
  return lines.joined(separator: "\n")
}

/// A PDF page as a bitmap, at roughly 200 dpi — enough for Vision to read
/// exam-paper print without turning a 30-page scan into a memory problem.
func render(_ page: PDFPage) -> CGImage? {
  let bounds = page.bounds(for: .mediaBox)
  let scale: CGFloat = 200.0 / 72.0
  let width = Int(bounds.width * scale), height = Int(bounds.height * scale)
  guard width > 0, height > 0,
    let ctx = CGContext(
      data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
      space: CGColorSpaceCreateDeviceRGB(),
      bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
  else { return nil }
  ctx.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 1))
  ctx.fill(CGRect(x: 0, y: 0, width: width, height: height))
  ctx.scaleBy(x: scale, y: scale)
  page.draw(with: .mediaBox, to: ctx)
  return ctx.makeImage()
}

func nonSpace(_ s: String) -> Int { s.unicodeScalars.filter { !CharacterSet.whitespacesAndNewlines.contains($0) }.count }

func emit(_ pages: [String], _ ocr: [Bool], skipped: Int = 0) {
  let data = try! JSONSerialization.data(withJSONObject: ["pages": pages, "ocr": ocr, "skipped": skipped])
  FileHandle.standardOutput.write(data)
}

let args = CommandLine.arguments
guard args.count == 2 || (args.count == 3 && Int(args[2]) != nil) else {
  FileHandle.standardError.write("usage: extract-text <file> [ocr-pages]\n".data(using: .utf8)!)
  exit(2)
}
let ocrBudget = args.count == 3 ? max(0, Int(args[2])!) : Int.max
let url = URL(fileURLWithPath: args[1])
let ext = url.pathExtension.lowercased()

switch ext {
case "pdf":
  guard let doc = PDFDocument(url: url) else { emit([], []); exit(0) }
  var pages = (0..<doc.pageCount).map { doc.page(at: $0)?.string ?? "" }
  var ocr = [Bool](repeating: false, count: pages.count)
  // The pages worth OCR, and of those the ones within budget, evenly spaced.
  let sparse = pages.indices.filter { doc.page(at: $0) != nil && nonSpace(pages[$0]) < sparseLayer }
  let chosen = sparse.count <= ocrBudget ? sparse : (0..<ocrBudget).map { sparse[$0 * sparse.count / ocrBudget] }
  for i in chosen {
    guard let page = doc.page(at: i), let image = render(page) else { continue }
    let text = pages[i]
    let read = recognise(image)
    if nonSpace(text) < scanThreshold || nonSpace(read) > nonSpace(text) {
      pages[i] = read
      ocr[i] = true
    }
  }
  emit(pages, ocr, skipped: sparse.count - chosen.count)
case "jpg", "jpeg", "png", "heic", "tif", "tiff":
  guard let image = NSImage(contentsOf: url),
    let cg = image.cgImage(forProposedRect: nil, context: nil, hints: nil)
  else { emit([], []); exit(0) }
  emit([recognise(cg)], [true])
case "docx", "doc", "rtf":
  let text = (try? NSAttributedString(url: url, options: [:], documentAttributes: nil))?.string ?? ""
  emit([text], [false])
default:
  emit([], [])
}
