// The words on a picture, top to bottom, for shots.py: swiftc -O ocr.swift -o ocr; ocr picture.png
// A virtual Mac has no Neural Engine, so the best reading that works here is used: each way is tried in turn.
import CoreML
import Foundation
import ImageIO
import Vision

let path = CommandLine.arguments[1]
guard let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil),
      let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else {
    let why = FileManager.default.fileExists(atPath: path) ? "is not a picture" : "was never written"
    FileHandle.standardError.write(Data("ocr: \(path) \(why)\n".utf8))
    exit(1)
}

/// The fast way misreads small text, and a virtual Mac's screen is 1x, so a small picture is read at three times its size.
func enlarged(_ image: CGImage) -> CGImage {
    let by = image.width < 2000 ? 3 : 1
    guard by > 1, let context = CGContext(data: nil, width: image.width * by, height: image.height * by, bitsPerComponent: 8,
                                          bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
                                          bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return image }
    context.interpolationQuality = .high
    context.draw(image, in: CGRect(x: 0, y: 0, width: image.width * by, height: image.height * by))
    return context.makeImage() ?? image
}

func words(_ level: VNRequestTextRecognitionLevel, cpu: Bool) throws -> [VNRecognizedTextObservation] {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = level
    request.usesLanguageCorrection = level == .fast      // without it the fast way reads "memo" as "rnemo"
    if cpu {
        for (stage, devices) in try request.supportedComputeStageDevices {
            if let device = devices.first(where: { if case .cpu = $0 { return true } else { return false } }) {
                request.setComputeDevice(device, for: stage)
            }
        }
    }
    try VNImageRequestHandler(cgImage: level == .fast ? enlarged(image) : image).perform([request])
    return request.results ?? []
}

func name(_ level: VNRequestTextRecognitionLevel, _ cpu: Bool) -> String {
    "\(level == .accurate ? "accurate" : "fast")\(cpu ? " on the CPU" : "")"
}

var failed = ""
// `ocr picture.png fast` skips the ways already seen to fail here, which cost most of a run's time.
let ways: [(VNRequestTextRecognitionLevel, Bool)] = [(.accurate, false), (.accurate, true), (.fast, false), (.fast, true)]
for (level, cpu) in CommandLine.arguments.contains("fast") ? Array(ways.suffix(2)) : ways {
    do {
        let lines = try words(level, cpu: cpu).sorted { $0.boundingBox.midY > $1.boundingBox.midY }
        for line in lines { if let best = line.topCandidates(1).first { print(best.string) } }
        // A fallback is said, so a word misread by the faster level is not mistaken for a word the screen lacks.
        if !failed.isEmpty { FileHandle.standardError.write(Data("ocr read with \(name(level, cpu)) after \(failed)\n".utf8)) }
        exit(0)
    } catch {
        let e = error as NSError
        failed += "\(name(level, cpu)) failed (\(e.domain) \(e.code)); "
    }
}
FileHandle.standardError.write(Data(failed.utf8))
exit(1)
