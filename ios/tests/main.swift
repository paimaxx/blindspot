// Tests for ios/BlindSpot/Updater.swift, run on a Mac (CI: .github/workflows/ios.yml):
//   swiftc ios/BlindSpot/Updater.swift ios/tests/main.swift -o /tmp/ota && /tmp/ota <served-dir> <port> [live]
// <served-dir> must be served over http on 127.0.0.1:<port> (python3 -m http.server).
import Foundation
import CryptoKit

var passes = 0, fails = 0
func ok(_ c: Bool, _ name: String) { if c { passes += 1; print("PASS \(name)") } else { fails += 1; print("FAIL \(name)") } }
func throwsError(_ f: () throws -> Any?) -> Bool { do { _ = try f(); return false } catch { return true } }
func none(_ f: () throws -> Updater.Found?) -> Bool { do { return try f() == nil } catch { print("  error: \(error)"); return false } }

let fm = FileManager.default
let served = URL(fileURLWithPath: CommandLine.arguments[1]), port = CommandLine.arguments[2]
let work = URL(fileURLWithPath: NSTemporaryDirectory()).appendingPathComponent("ota-\(getpid())")
try? fm.removeItem(at: work)
func put(_ dir: URL, _ path: String, _ s: String) {
  let u = dir.appendingPathComponent(path)
  try! fm.createDirectory(at: u.deletingLastPathComponent(), withIntermediateDirectories: true)
  try! s.data(using: .utf8)!.write(to: u)
}
func text(_ d: Data?) -> String { d.flatMap { String(data: $0, encoding: .utf8) } ?? "<nil>" }
let game = ["index.html": "<b>game</b>", "js/a.js": "a1", "js/b.js": "b1"]

// A version of the game on the test server, and the feed that announces it.
func release(_ v: Int, _ files: [String: String], feedName: String = "feed.json", extra: [String: Any] = [:],
             omit: [String] = [], lie: String? = nil) {
  let dir = served.appendingPathComponent("v\(v)")
  var list: [String: [Any]] = [:]
  var all = files; all["version.json"] = "{\"version\": \(v)}"
  for (p, s) in all {
    let d = s.data(using: .utf8)!
    list[p] = [p == lie ? String(repeating: "0", count: 64) : Updater.sha256(d), d.count]
    if !omit.contains(p) { put(dir, p, s) }
  }
  var feed: [String: Any] = ["version": v, "notes": "v\(v) notes", "base": "http://127.0.0.1:\(port)/v\(v)/", "files": list]
  for (k, x) in extra { feed[k] = x }
  try! JSONSerialization.data(withJSONObject: feed).write(to: served.appendingPathComponent(feedName))
}
let FEED = "http://127.0.0.1:\(port)/feed.json"

// the copy "inside the app"
let bundle = work.appendingPathComponent("bundle")
for (p, s) in game { put(bundle, p, s) }
put(bundle, "version.json", "{\"version\": 1}")
let root = work.appendingPathComponent("updates")
func app() -> Updater { let u = Updater(root: root, bundled: bundle, nativeVersion: 1, allowHttp: true); return u }

var u = app(); u.startup()
ok(u.version == 1 && text(u.read("js/a.js")) == "a1", "plays the bundled copy")
ok(u.read("../etc/passwd") == nil && u.read("/abs") == nil, "refuses unsafe paths")

// v2 changes a.js only; b.js is deliberately missing on the server, so it must be copied, not downloaded
release(2, game.merging(["js/a.js": "a2"]) { $1 }, omit: ["js/b.js", "index.html"])
var f = try? u.check(FEED, appUrl: "x")
ok(f?.version == 2 && f?.needsApp == false && f?.notes == "v2 notes", "finds v2")
ok(text(u.read("js/a.js")) == "a1", "keeps playing v1 until it switches")
ok(none { try u.check(FEED, appUrl: "x") }, "does not offer v2 twice")
u = app(); ok(u.startup() == false && u.version == 2, "next start switches to v2")
ok(text(u.read("js/a.js")) == "a2" && text(u.read("js/b.js")) == "b1", "v2 files, unchanged ones copied locally")
u.confirm(); u = app(); u.startup(); ok(u.version == 2, "v2 stays after a confirmed start")

release(3, game.merging(["js/a.js": "a3"]) { $1 }, lie: "js/a.js")
ok(throwsError { try u.check(FEED, appUrl: "x") }, "rejects a checksum mismatch")
u = app(); u.startup(); ok(u.version == 2, "still v2 after a bad download")

release(3, game.merging(["../evil": "x"]) { $1 })
ok(throwsError { try u.check(FEED, appUrl: "x") }, "rejects a path outside the game")

release(3, game, extra: ["minNativeIOS": 2, "ios": "https://apps.apple.com/app/blind-spot"])
f = try? u.check(FEED, appUrl: "x")
ok(f?.needsApp == true && f?.appUrl == "https://apps.apple.com/app/blind-spot", "asks for a new app when the Swift side must change")
release(3, game, extra: ["minNative": 9])
f = try? u.check(FEED, appUrl: "x")
ok(f?.version == 3 && f?.needsApp == false, "ignores Android's minNative")

// v3 never reaches the title screen: after three more starts it is rolled back for good
for _ in 0..<3 { u = app(); u.startup() }
ok(u.version == 3, "v3 on trial for three starts")
u = app(); ok(u.startup() == true && u.version == 2, "fourth unconfirmed start rolls back to v2")
ok(none { try u.check(FEED, appUrl: "x") }, "never offers the bad v3 again")

// "Open it" switches at once; the watchdog rolls a broken one back
release(4, game.merging(["js/a.js": "a4"]) { $1 })
_ = try? u.check(FEED, appUrl: "x")
ok(u.applyPending() && u.version == 4 && text(u.read("js/a.js")) == "a4", "Open it switches to v4 at once")
ok(u.rollback() && u.version == 2, "watchdog rolls v4 back to v2")

// the feed moves house
try! JSONSerialization.data(withJSONObject: ["moved": "https://127.0.0.1:\(port)/feed2.json", "version": 0]).write(to: served.appendingPathComponent("feed.json"))
ok(none { try u.check(FEED, appUrl: "x") }, "follows a moved feed (https only)")
let strict = Updater(root: work.appendingPathComponent("strict"), bundled: bundle, nativeVersion: 1)
ok(throwsError { try strict.check(FEED, appUrl: "x") }, "refuses a plain-http feed outside tests")

// the real feed on GitHub, from an empty app: every file downloaded and checked
if CommandLine.arguments.count > 3 && CommandLine.arguments[3] == "live" {
  let empty = work.appendingPathComponent("empty"); try! fm.createDirectory(at: empty, withIntermediateDirectories: true)
  let live = Updater(root: work.appendingPathComponent("live"), bundled: empty, nativeVersion: 1)
  let t0 = Date()
  do {
    let lf = try live.check("https://raw.githubusercontent.com/paimaxx/blindspot/main/update/latest.json", appUrl: "x")
    live.startup()
    ok((lf?.version ?? 0) >= 8 && live.version == lf?.version && live.read("index.html") != nil && live.read("js/game.js") != nil,
       "live feed: v\(lf?.version ?? 0) downloaded and verified in \(String(format: "%.1f", Date().timeIntervalSince(t0))) s")
  } catch { ok(false, "live feed: \(error)") }
}

print("\(passes) passed, \(fails) failed")
exit(fails == 0 ? 0 : 1)
