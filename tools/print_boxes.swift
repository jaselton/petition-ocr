// Local Apple Vision helper for printed headers, serials and counts.
// Usage: swiftc -O tools/print_boxes.swift -o /tmp/print-boxes
//        /tmp/print-boxes image.png [image2.jpg ...] > private.jsonl
import Foundation
import Vision
import ImageIO

struct Reading: Encodable {
    let text: String
    let confidence: Float
    let x, y, width, height: CGFloat
}
struct Page: Encodable {
    let input: Int
    let readings: [Reading]
}
let files = CommandLine.arguments.dropFirst()
guard !files.isEmpty else {
    FileHandle.standardError.write(Data("Pass one or more local PNG or JPEG files.\n".utf8))
    exit(2)
}
var failures = 0
for (index, file) in files.enumerated() {
    autoreleasepool {
        let url = URL(fileURLWithPath: file)
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.usesLanguageCorrection = false
        do {
            guard ["png", "jpg", "jpeg"].contains(url.pathExtension.lowercased()) else {
                throw CocoaError(.fileReadUnsupportedScheme)
            }
            try VNImageRequestHandler(url: url, options: [:]).perform([request])
            let readings: [Reading] = (request.results ?? []).compactMap { item in
                guard let best = item.topCandidates(1).first else { return nil }
                let box = item.boundingBox
                return Reading(text: best.string, confidence: best.confidence, x: box.minX,
                               y: 1 - box.maxY, width: box.width, height: box.height)
            }
            let data = try JSONEncoder().encode(Page(input: index+1, readings: readings))
            FileHandle.standardOutput.write(data)
            FileHandle.standardOutput.write(Data([10]))
        } catch {
            failures += 1
            FileHandle.standardError.write(Data("Check input \(index+1). No reading recorded.\n".utf8))
        }
    }
}
if failures != 0 { exit(1) }
