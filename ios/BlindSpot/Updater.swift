import Foundation
import CryptoKit

/// Over-the-air game updates: the Swift twin of android/.../Updater.java, reading the same feed (update/latest.json).
///
/// The feed lists every game file with its SHA-256 and size, and a base URL pinned to one commit. A check downloads
/// only the files that changed (unchanged ones are copied from the copy being played) into a new folder, verifies every
/// hash, and only then marks it ready. The switch happens at the next start, or at once when the player taps "Open it".
///
/// Safety: a new version is "on trial" until the game reports it reached the title screen. If it doesn't (a 30 s
/// watchdog in GameViewController, or three starts in a row), it is rolled back and never offered again.
final class Updater {
  struct Found { var version = 0; var notes = ""; var needsApp = false; var appUrl = "" }
  enum Failure: Error { case bad(String) }

  static let maxFile = 25 << 20, maxTotal = 80 << 20, maxFiles = 3000

  let root: URL, bundled: URL, nativeVersion: Int, bundledVersion: Int, allowHttp: Bool
  private var st: [String: String] = [:]
  private let lock = NSRecursiveLock()
  private var activeV = 0                       // the version being played; 0 = the copy inside the app
  private let fm = FileManager.default

  init(root: URL, bundled: URL, nativeVersion: Int, allowHttp: Bool = false) {
    self.root = root; self.bundled = bundled; self.nativeVersion = nativeVersion; self.allowHttp = allowHttp
    bundledVersion = Updater.versionOf(bundled.appendingPathComponent("version.json"))
    try? fm.createDirectory(at: root, withIntermediateDirectories: true)
    if let d = try? Data(contentsOf: root.appendingPathComponent("state.json")),
       let o = try? JSONSerialization.jsonObject(with: d) as? [String: String] { st = o }
    activeV = num("active")
  }

  static func versionOf(_ url: URL) -> Int {
    guard let d = try? Data(contentsOf: url), let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any] else { return 1 }
    return (o["version"] as? Int) ?? 1
  }

  /// The game version being played.
  var version: Int { locked { activeV == 0 ? bundledVersion : activeV } }

  // ------------------------------------------------------------------ the life cycle
  /// Once per app start, before the game loads. Returns true if it rolled back an update that never started.
  @discardableResult func startup() -> Bool {
    locked {
      var a = num("active")
      if a != 0 && (a <= bundledVersion || !valid(a)) { a = 0 }        // a newer app was installed, or the files are gone
      let p = num("pending")
      if p > max(a, bundledVersion) && valid(p) && !isBad(p) { set("previous", a); a = p; set("trials", 0) }
      set("pending", 0)
      var rolledBack = false
      if a != 0 && num("confirmed") != a {                              // still on trial
        let t = num("trials") + 1; set("trials", t)
        if t > 3 { markBad(a); a = validOr0(num("previous")); set("trials", 0); rolledBack = true }
      }
      set("active", a); save(); activeV = a
      cleanup()
      return rolledBack
    }
  }

  /// The game reached its title screen: this version works.
  func confirm() {
    locked { if num("confirmed") != activeV { set("confirmed", activeV); set("trials", 0); save() } }
  }

  /// The watchdog: the game never came up. Go back to the version before.
  func rollback() -> Bool {
    locked {
      var a = activeV
      if a == 0 || num("confirmed") == a { return false }
      markBad(a); a = validOr0(num("previous")); set("active", a); set("trials", 0); save(); activeV = a
      return true
    }
  }

  /// The player tapped "Open it": switch to the downloaded version now.
  func applyPending() -> Bool {
    locked {
      let p = num("pending")
      if p <= max(activeV, bundledVersion) || !valid(p) || isBad(p) { return false }
      set("previous", activeV); set("active", p); set("pending", 0); set("trials", 1); save(); activeV = p
      return true
    }
  }

  /// A file of the version being played, or nil.
  func read(_ path: String) -> Data? {
    guard Updater.safe(path) else { return nil }
    let a = locked { activeV }
    if a != 0, let d = try? Data(contentsOf: dir(a).appendingPathComponent(path)) { return d }
    return try? Data(contentsOf: bundled.appendingPathComponent(path))
  }

  static func safe(_ p: String) -> Bool {
    p.range(of: "^[A-Za-z0-9_.-]+(/[A-Za-z0-9_.-]+)*$", options: .regularExpression) != nil && !p.contains("..")
  }

  // ------------------------------------------------------------------ the check (call on a background queue)
  /// Fetch the feed; if there is a newer version, download and verify it. Returns what was found, or nil.
  func check(_ defaultFeed: String, appUrl: String) throws -> Found? {
    let feed = locked { st["feed"] ?? defaultFeed }
    let bust = (feed.contains("?") ? "&" : "?") + "t=\(Int(Date().timeIntervalSince1970 / 60))"
    guard let m = try JSONSerialization.jsonObject(with: get(feed + bust, max: 512 * 1024)) as? [String: Any] else { throw Failure.bad("feed") }
    if let moved = m["moved"] as? String, moved.hasPrefix("https://"), moved != feed {   // the feed has a new home
      locked { st["feed"] = moved; save() }
      return nil
    }
    guard let v = m["version"] as? Int else { throw Failure.bad("feed version") }
    let have: Int? = locked { isBad(v) ? nil : max(activeV, bundledVersion, num("pending")) }
    guard let h = have, v > h else { return nil }
    var f = Found(); f.version = v; f.notes = (m["notes"] as? String) ?? ""
    // the iPhone app has its own native version: Android's minNative moves with the Java side, not this one
    if ((m["minNativeIOS"] as? Int) ?? 1) > nativeVersion { f.needsApp = true; f.appUrl = (m["ios"] as? String) ?? appUrl; return f }

    guard let base = m["base"] as? String, let files = m["files"] as? [String: [Any]] else { throw Failure.bad("feed files") }
    try checkUrl(base)
    if files["index.html"] == nil || files.count > Updater.maxFiles { throw Failure.bad("feed") }
    let stage = root.appendingPathComponent("v\(v).part")
    try? fm.removeItem(at: stage)
    try fm.createDirectory(at: stage, withIntermediateDirectories: true)
    var total = 0
    for (path, e) in files.sorted(by: { $0.key < $1.key }) {
      guard Updater.safe(path) else { throw Failure.bad("bad path \(path)") }
      guard e.count >= 2, let sha = (e[0] as? String)?.lowercased(), let size = e[1] as? Int else { throw Failure.bad("bad entry \(path)") }
      total += size
      if size < 0 || size > Updater.maxFile || total > Updater.maxTotal { throw Failure.bad("too big \(path)") }
      let out = stage.appendingPathComponent(path)
      try fm.createDirectory(at: out.deletingLastPathComponent(), withIntermediateDirectories: true)
      if let cur = read(path), Updater.sha256(cur) == sha { try cur.write(to: out); continue }   // unchanged: copy, don't download
      let d = try get(base + path, max: size)
      if d.count != size || Updater.sha256(d) != sha { throw Failure.bad("checksum mismatch \(path)") }
      try d.write(to: out)
    }
    try locked {
      let ready = dir(v)
      try? fm.removeItem(at: ready)
      try fm.moveItem(at: stage, to: ready)
      set("pending", v); save()
    }
    return f
  }

  func get(_ url: String, max: Int) throws -> Data {
    try checkUrl(url)
    guard let u = URL(string: url) else { throw Failure.bad("url \(url)") }
    var req = URLRequest(url: u, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20)
    req.httpMethod = "GET"
    let done = DispatchSemaphore(value: 0)
    var result: Result<Data, Error> = .failure(Failure.bad("no answer"))
    URLSession.shared.dataTask(with: req) { data, resp, err in
      if let err = err { result = .failure(err) }
      else if let r = resp as? HTTPURLResponse, r.statusCode != 200 { result = .failure(Failure.bad("\(url) -> \(r.statusCode)")) }
      else if let data = data, data.count <= max { result = .success(data) }
      else { result = .failure(Failure.bad("too long \(url)")) }
      done.signal()
    }.resume()
    done.wait()
    return try result.get()
  }

  func checkUrl(_ u: String) throws {
    if !(u.hasPrefix("https://") || (allowHttp && u.hasPrefix("http://"))) { throw Failure.bad("not https: \(u)") }
  }

  static func sha256(_ d: Data) -> String { SHA256.hash(data: d).map { String(format: "%02x", $0) }.joined() }

  // ------------------------------------------------------------------ bookkeeping
  private func locked<T>(_ f: () throws -> T) rethrows -> T { lock.lock(); defer { lock.unlock() }; return try f() }
  func dir(_ v: Int) -> URL { root.appendingPathComponent("v\(v)") }
  private func valid(_ v: Int) -> Bool { v > 0 && fm.fileExists(atPath: dir(v).appendingPathComponent("index.html").path) }
  private func validOr0(_ v: Int) -> Int { v > bundledVersion && valid(v) && !isBad(v) ? v : 0 }
  private func isBad(_ v: Int) -> Bool { (st["bad"] ?? "").split(separator: ",").contains { $0 == "\(v)" } }
  private func markBad(_ v: Int) { let b = st["bad"] ?? ""; st["bad"] = b.isEmpty ? "\(v)" : b + ",\(v)" }
  private func num(_ k: String) -> Int { Int(st[k] ?? "0") ?? 0 }
  private func set(_ k: String, _ v: Int) { st[k] = "\(v)" }
  private func save() {
    guard let d = try? JSONSerialization.data(withJSONObject: st) else { return }
    try? d.write(to: root.appendingPathComponent("state.json"), options: .atomic)
  }
  private func cleanup() {
    let keep: Set<String> = ["v\(num("active"))", "v\(num("pending"))", "v\(num("previous"))"]
    for u in (try? fm.contentsOfDirectory(at: root, includingPropertiesForKeys: nil)) ?? [] {
      var isDir: ObjCBool = false
      if fm.fileExists(atPath: u.path, isDirectory: &isDir), isDir.boolValue,
         u.lastPathComponent.hasPrefix("v"), !keep.contains(u.lastPathComponent) { try? fm.removeItem(at: u) }
    }
  }
}
