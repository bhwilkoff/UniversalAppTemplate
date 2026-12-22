// What macwin may touch. No windows, events, or permissions are used here, so
// tests/test_macwin_rules.py can check every answer without running macwin.
import Foundation

struct ProcessInfoRow { let parent: pid_t; let started: String }

/// A job record, as macjob.py writes it to ~/.device-lease/jobs.
struct Job: Decodable {
  let macjob: pid_t
  let macjob_started: String
  let seen: [String: String]
}

struct Permissions { let screen: Bool, accessibility: Bool, events: Bool }
struct Refusal: Error { let why: String; let code: Int32 }

/// A process macwin may see and drive. Only authorize() can make one, and every function
/// that captures, reads, or drives takes one, so none can be reached without the checks.
struct Target {
  let pid: pid_t
  fileprivate init(_ pid: pid_t) { self.pid = pid }
}

/// `ps -axo pid=,ppid=,lstart=`: the same start time, in the same words, as macjob records.
func parseProcesses(_ text: String) -> [pid_t: ProcessInfoRow] {
  var table: [pid_t: ProcessInfoRow] = [:]
  for line in text.split(separator: "\n") {
    let w = line.split(separator: " ", maxSplits: 2, omittingEmptySubsequences: true)
    if w.count == 3, let pid = pid_t(w[0]), let parent = pid_t(w[1]) {
      table[pid] = ProcessInfoRow(parent: parent, started: w[2].trimmingCharacters(in: .whitespaces))
    }
  }
  return table
}

/// True for a process a live macjob started, or a descendant of one. Numbers are reused, so
/// a number alone proves nothing: the start time must match too.
func startedByHarness(_ pid: pid_t, _ jobs: [Job], _ table: [pid_t: ProcessInfoRow]) -> Bool {
  var ours = Set<pid_t>()
  for job in jobs where table[job.macjob]?.started == job.macjob_started {
    for (number, started) in job.seen {
      if let p = pid_t(number), table[p]?.started == started { ours.insert(p) }
    }
  }
  var at = pid
  for _ in 0..<64 {
    if ours.contains(at) { return true }
    guard let parent = table[at]?.parent, parent > 1 else { return false }
    at = parent
  }
  return false
}

let needsScreen: Set = ["shot"]
let needsAccessibility: Set = ["tree", "press", "set", "focus"]
let needsEvents: Set = ["type", "click", "scroll"]

/// The permission this command lacks. Asked before any call that would make macOS raise
/// its own prompt in front of the owner.
func missingPermission(_ command: String, _ have: Permissions) -> String? {
  if needsScreen.contains(command) && !have.screen { return "Screen Recording" }
  if needsAccessibility.contains(command) && !have.accessibility { return "Accessibility" }
  if needsEvents.contains(command) && !have.events { return "Accessibility (sending events)" }
  return nil
}

func authorize(_ command: String, _ pid: pid_t, text: String? = nil, jobs: [Job],
               table: [pid_t: ProcessInfoRow], have: Permissions) -> Result<Target, Refusal> {
  if table[pid] == nil { return .failure(Refusal(why: "no process \(pid)", code: 2)) }
  if !startedByHarness(pid, jobs, table) {
    return .failure(Refusal(why: "REFUSED: \(pid) was not started by macjob, so it may be the owner's. "
      + "Start your app with: macjob.py run -- App.app/Contents/MacOS/App", code: 3))
  }
  if let missing = missingPermission(command, have) {
    return .failure(Refusal(why: "this terminal has no \(missing) permission. Nothing was done; "
      + "the owner grants it in System Settings, Privacy & Security", code: 4))
  }
  if command == "type" && (text ?? "").isEmpty { return .failure(Refusal(why: "there is no text to type", code: 2)) }
  return .success(Target(pid))
}
