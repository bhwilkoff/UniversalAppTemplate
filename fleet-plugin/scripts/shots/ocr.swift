// The words on a picture, top to bottom, for shots.py: swiftc -O ocr.swift -o ocr; ocr picture.png
// A virtual Mac has no Neural Engine, so the best reading that works here is used: each way is tried in turn.
import CoreML
import Foundation
import ImageIO
import Vision

guard let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: CommandLine.arguments[1]) as CFURL, nil),
      let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else {
    FileHandle.standardError.write(Data("ocr: not a picture\n".utf8))
    exit(1)
}

func words(_ level: VNRequestTextRecognitionLevel, cpu: Bool) throws -> [VNRecognizedTextObservation] {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = level
    request.usesLanguageCorrection = false
    if cpu {
        for (stage, devices) in try request.supportedComputeStageDevices {
            if let device = devices.first(where: { if case .cpu = $0 { return true } else { return false } }) {
                request.setComputeDevice(device, for: stage)
            }
        }
    }
    try VNImageRequestHandler(cgImage: image).perform([request])
    return request.results ?? []
}

var failed = ""
for (level, cpu) in [(VNRequestTextRecognitionLevel.accurate, false), (.accurate, true), (.fast, false), (.fast, true)] {
    do {
        let lines = try words(level, cpu: cpu).sorted { $0.boundingBox.midY > $1.boundingBox.midY }
        for line in lines { if let best = line.topCandidates(1).first { print(best.string) } }
        exit(0)
    } catch {
        failed += "ocr: level \(level.rawValue), cpu \(cpu): \(error)\n"
    }
}
FileHandle.standardError.write(Data(failed.utf8))
exit(1)
