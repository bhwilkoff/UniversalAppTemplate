// The words on pictures, top to bottom, for shots.py: swiftc -O ocr.swift -o ocr; ocr picture.png
// `ocr serve` reads the path of a picture from each line it is given, and ends each answer with a line that starts with U+0004.
// One reader then serves a whole run: it starts once, and tries each way of reading once.
// A virtual Mac has no Neural Engine, so the best reading that works here is used: each way is tried in turn.
import CoreML
import Foundation
import ImageIO
import Vision

struct Unreadable: Error { let why: String }

func picture(_ path: String) throws -> CGImage {
    guard let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil),
          let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else {
        throw Unreadable(why: "\(path) \(FileManager.default.fileExists(atPath: path) ? "is not a picture" : "was never written")")
    }
    return image
}

/// The fast way misreads small text, so a picture is read enlarged: three times a 1x screen, twice any other.
func enlarged(_ image: CGImage) -> CGImage {
    let by = image.width < 2000 ? 3 : 2
    guard let context = CGContext(data: nil, width: image.width * by, height: image.height * by, bitsPerComponent: 8,
                                          bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
                                          bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return image }
    context.interpolationQuality = .high
    context.draw(image, in: CGRect(x: 0, y: 0, width: image.width * by, height: image.height * by))
    return context.makeImage() ?? image
}

func words(_ image: CGImage, _ level: VNRequestTextRecognitionLevel, cpu: Bool) throws -> [VNRecognizedTextObservation] {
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

var ways: [(VNRequestTextRecognitionLevel, Bool)] = [(.accurate, false), (.accurate, true), (.fast, false), (.fast, true)]

/// The words, and which ways failed first. A way that fails here is not tried again: on a virtual Mac that cost most of a run.
func read(_ path: String) throws -> (lines: [String], fell: String) {
    let image = try picture(path)
    var failed = ""
    for (tried, (level, cpu)) in ways.enumerated() {
        do {
            let found = try words(image, level, cpu: cpu).sorted { $0.boundingBox.midY > $1.boundingBox.midY }
            ways.removeFirst(tried)
            // A fallback is said, so a word misread by the faster level is not mistaken for a word the screen lacks.
            return (found.compactMap { $0.topCandidates(1).first?.string }, failed.isEmpty ? "" : "ocr read with \(name(level, cpu)) after \(failed)")
        } catch {
            let e = error as NSError
            failed += "\(name(level, cpu)) failed (\(e.domain) \(e.code)); "
        }
    }
    throw Unreadable(why: failed)
}

setvbuf(stdout, nil, _IOLBF, 0)
if CommandLine.arguments[1] == "serve" {
    while let path = readLine() {
        autoreleasepool {
            do {
                let (lines, fell) = try read(path)
                for line in lines { print(line) }
                print("\u{4}ok \(fell)")
            } catch { print("\u{4}no \((error as? Unreadable)?.why ?? "\(error)")") }
        }
    }
    exit(0)
}
do {
    let (lines, fell) = try read(CommandLine.arguments[1])
    for line in lines { print(line) }
    if !fell.isEmpty { FileHandle.standardError.write(Data("\(fell)\n".utf8)) }
} catch {
    FileHandle.standardError.write(Data("ocr: \((error as? Unreadable)?.why ?? "\(error)")\n".utf8))
    exit(1)
}
