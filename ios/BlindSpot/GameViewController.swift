import UIKit
import WebKit

/// The game in a full-screen WKWebView. Its files come from the app, or from a newer copy the Updater downloaded,
/// served on blindspot://game/ so ES modules, the import map and localStorage behave as on the web. Works offline.
/// The game talks to the app through window.BlindSpotApp, the same bridge the Android app offers.
final class GameViewController: UIViewController, WKScriptMessageHandler, WKNavigationDelegate {
  static let scheme = "blindspot", start = URL(string: "blindspot://game/index.html")!
  static let native = 1          // this app shell; the feed's minNativeIOS asks for a newer app when the Swift side changes
  static let feed = "https://raw.githubusercontent.com/paimaxx/blindspot/main/update/latest.json"
  static let appPage = "https://apps.apple.com/"                           // where a new app version is (set the app's own App Store link once it has one)
  /// Over-the-air game updates (the feed). Off in the App Store build: App Review guideline 2.5.2 doesn't allow an app to
  /// download code that changes its features, so store players get new bags through App Store updates instead.
  /// Set BSOverTheAirUpdates to YES in Info.plist for a build you install yourself with Xcode.
  static let otaUpdates = (Bundle.main.object(forInfoDictionaryKey: "BSOverTheAirUpdates") as? Bool) ?? false
  static let openable = ["https://github.com/paimaxx/", "https://paimaxx.github.io/", "https://apps.apple.com/"]

  let up: Updater = {
    let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
    return Updater(root: support.appendingPathComponent("updates"),
                   bundled: Bundle.main.resourceURL!.appendingPathComponent("www"), nativeVersion: GameViewController.native)
  }()
  let shop = Shop()                    // the Full Basket in-app purchase (StoreKit)
  var web: WKWebView!
  var found: Updater.Found?            // a downloaded update waiting for "Open it", or a new app to get
  var booted = false                   // the game reached its title screen this load
  var lastCheck: Date?
  var checking = false
  let bg = UIColor(red: 18 / 255, green: 12 / 255, blue: 10 / 255, alpha: 1)

  override func viewDidLoad() {
    super.viewDidLoad()
    up.startup()                                  // switches to a downloaded update, or rolls back one that never started
    view.backgroundColor = bg
    let c = WKWebViewConfiguration()
    c.setURLSchemeHandler(GameFiles(up), forURLScheme: Self.scheme)
    c.mediaTypesRequiringUserActionForPlayback = []          // the synthesized music starts without an extra tap
    c.allowsInlineMediaPlayback = true
    c.userContentController.add(WeakHandler(self), name: "bs")
    web = WKWebView(frame: view.bounds, configuration: c)
    web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    web.isOpaque = false
    web.backgroundColor = bg
    web.scrollView.backgroundColor = bg
    web.scrollView.isScrollEnabled = false
    web.scrollView.bounces = false
    web.scrollView.contentInsetAdjustmentBehavior = .never
    web.allowsBackForwardNavigationGestures = false
    web.navigationDelegate = self
    #if DEBUG
    if #available(iOS 16.4, *) { web.isInspectable = true }  // Safari > Develop > your iPhone, while testing
    #endif
    view.addSubview(web)
    let nc = NotificationCenter.default
    nc.addObserver(self, selector: #selector(background), name: UIApplication.didEnterBackgroundNotification, object: nil)
    nc.addObserver(self, selector: #selector(foreground), name: UIApplication.willEnterForegroundNotification, object: nil)
    UIApplication.shared.isIdleTimerDisabled = true          // the screen stays on while playing
    shop.send = { [weak self] st in self?.tellStore(st) }
    shop.start()
    load()
    if Self.otaUpdates { checkSoon(5) }
  }

  // The bridge, injected before the game's own scripts. update() and version() must answer at once (the game calls
  // them synchronously, as on Android), so the app keeps their answers in the page.
  func bridgeScript() -> String {
    """
    (function () {
      var post = function (m) { window.webkit.messageHandlers.bs.postMessage(m); };
      window.__bsUpdate = ''; window.__bsVersion = \(up.version);
      window.BlindSpotApp = {
        platform: 'ios',
        booted: function () { post({ op: 'booted' }); },
        update: function () { return window.__bsUpdate || ''; },
        version: function () { return window.__bsVersion; },
        applyUpdate: function () { post({ op: 'apply' }); },
        openUrl: function (u) { post({ op: 'open', url: String(u) }); },
        share: function (t) { post({ op: 'share', text: String(t) }); },
        canBuy: function () { return true; },
        storeRefresh: function () { post({ op: 'storeRefresh' }); },
        buy: function () { post({ op: 'buy' }); },
        restore: function () { post({ op: 'restore' }); }
      };
      // script errors reach the Xcode console (and the CI check) instead of vanishing
      window.addEventListener('error', function (e) { post({ op: 'log', msg: 'JS error: ' + e.message + ' @ ' + e.filename + ':' + e.lineno }); });
      window.addEventListener('unhandledrejection', function (e) { post({ op: 'log', msg: 'JS rejection: ' + (e.reason && e.reason.stack || e.reason) }); });
      // iPhones have no navigator.vibrate: the game's haptics go to the Taptic Engine instead
      try { Object.defineProperty(navigator, 'vibrate', { configurable: true, value: function (p) { post({ op: 'buzz', p: [].concat(p).map(Number) }); return true; } }); } catch (e) {}
    })();
    """
  }

  func load() {
    booted = false
    let u = web.configuration.userContentController
    u.removeAllUserScripts()
    u.addUserScript(WKUserScript(source: bridgeScript(), injectionTime: .atDocumentStart, forMainFrameOnly: true))
    web.load(URLRequest(url: Self.start))
    armWatchdog()
  }

  // If a freshly updated game never reaches its title screen, go back to the version before.
  func armWatchdog() {
    let v = up.version
    DispatchQueue.main.asyncAfter(deadline: .now() + 30) { [weak self] in
      guard let s = self, !s.booted, s.up.version == v, s.up.rollback() else { return }
      s.load()
    }
  }

  // Look for a game update in the background: at start, then when the app comes back after a while.
  func checkSoon(_ delay: Double) {
    DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in
      guard let s = self, !s.checking else { return }
      s.checking = true; s.lastCheck = Date()
      let up = s.up, feed = Self.feed, page = Self.appPage
      DispatchQueue.global(qos: .utility).async {
        let f: Updater.Found? = (try? up.check(feed, appUrl: page)) ?? nil   // offline, or no feed yet: try again later
        DispatchQueue.main.async {
          s.checking = false
          if let f = f { s.found = f; s.tellGame() }
        }
      }
    }
  }

  func foundJson() -> String {
    guard let f = found else { return "" }
    let o: [String: Any] = ["version": f.version, "notes": f.notes, "needsApp": f.needsApp, "apk": f.appUrl]
    guard let d = try? JSONSerialization.data(withJSONObject: o), let s = String(data: d, encoding: .utf8) else { return "" }
    return s
  }
  // The store's answer for the game (js/shop.js reads it in window.BS_STORE)
  func tellStore(_ st: [String: Any]) {
    guard let d = try? JSONSerialization.data(withJSONObject: st), let j = String(data: d, encoding: .utf8) else { return }
    web.evaluateJavaScript("window.BS_STORE && BS_STORE(\(j));")
  }
  func tellGame() {
    let j = foundJson()
    if j.isEmpty { return }
    let quoted = String(data: try! JSONSerialization.data(withJSONObject: [j]), encoding: .utf8)!.dropFirst().dropLast()
    web.evaluateJavaScript("window.__bsUpdate = \(quoted); window.BS_UPDATE && BS_UPDATE(\(j));")
  }

  // What the game asks of the app (window.BlindSpotApp). Only the bundled game is ever loaded.
  func userContentController(_ ucc: WKUserContentController, didReceive msg: WKScriptMessage) {
    guard msg.frameInfo.isMainFrame, msg.frameInfo.request.url?.scheme == Self.scheme,
          let m = msg.body as? [String: Any], let op = m["op"] as? String else { return }
    switch op {
    case "booted":
      booted = true; up.confirm()
      NSLog("BlindSpot: game v%d reached the title screen", up.version)
      web.evaluateJavaScript("window.__bsVersion = \(up.version);")
    case "apply":
      if let f = found, !f.needsApp, up.applyPending() { found = nil; load() }
    case "open":
      if let s = m["url"] as? String, Self.openable.contains(where: { s.hasPrefix($0) }), let u = URL(string: s) {
        UIApplication.shared.open(u)
      }
    case "share":
      let a = UIActivityViewController(activityItems: [(m["text"] as? String) ?? ""], applicationActivities: nil)
      a.popoverPresentationController?.sourceView = view            // iPad
      a.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.maxY - 120, width: 1, height: 1)
      present(a, animated: true)
    case "storeRefresh":
      Task { await shop.refresh() }
    case "buy":
      Task { await shop.buy() }
    case "restore":
      Task { await shop.restore() }
    case "buzz":
      buzz(((m["p"] as? [Any]) ?? []).compactMap { ($0 as? NSNumber)?.doubleValue })
    case "log":
      NSLog("BlindSpot %@", String(describing: m["msg"] ?? ""))
    default: break
    }
  }

  // A vibration pattern [on, off, on, ...] in ms becomes taps: short ones light, long ones heavy.
  func buzz(_ p: [Double]) {
    var at = 0.0
    for (i, ms) in p.prefix(12).enumerated() {
      let ms = max(0, min(ms, 1000))
      if i % 2 == 0 && ms > 0 {
        let style: UIImpactFeedbackGenerator.FeedbackStyle = ms <= 20 ? .light : ms <= 50 ? .medium : .heavy
        DispatchQueue.main.asyncAfter(deadline: .now() + at / 1000) { UIImpactFeedbackGenerator(style: style).impactOccurred() }
      }
      at += ms
    }
  }

  // Stay inside the game; links the game opens on purpose go through openUrl.
  func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
    decisionHandler(a.request.url?.scheme == Self.scheme ? .allow : .cancel)
  }
  // iOS may stop a page in the background to free memory: bring the game back.
  func webViewWebContentProcessDidTerminate(_ w: WKWebView) { load() }

  @objc func background() {
    web.evaluateJavaScript("window.BS_PAUSE && BS_PAUSE(true)")
  }
  @objc func foreground() {
    web.evaluateJavaScript("window.BS_PAUSE && BS_PAUSE(false)")
    if Self.otaUpdates, let l = lastCheck, Date().timeIntervalSince(l) > 2 * 3600 { checkSoon(1.5) }
  }
}

/// Serves the game's files to the WKWebView from the version being played.
final class GameFiles: NSObject, WKURLSchemeHandler {
  let up: Updater
  init(_ up: Updater) { self.up = up }

  func webView(_ w: WKWebView, start task: WKURLSchemeTask) {
    guard let url = task.request.url else { return }
    var p = url.path
    if p.isEmpty || p == "/" { p = "/index.html" }
    let path = String(p.dropFirst())
    var h = ["Content-Type": Self.mime(path), "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*"]
    if let d = up.read(path) {
      h["Content-Length"] = "\(d.count)"
      task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: h)!)
      task.didReceive(d)
    } else {
      task.didReceive(HTTPURLResponse(url: url, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: h)!)
    }
    task.didFinish()
  }
  func webView(_ w: WKWebView, stop task: WKURLSchemeTask) {}

  static func mime(_ p: String) -> String {
    switch (p as NSString).pathExtension.lowercased() {
    case "html": return "text/html; charset=utf-8"
    case "js", "mjs": return "text/javascript; charset=utf-8"
    case "css": return "text/css; charset=utf-8"
    case "json", "webmanifest": return "application/json"
    case "png": return "image/png"
    case "jpg", "jpeg": return "image/jpeg"
    case "svg": return "image/svg+xml"
    case "woff2": return "font/woff2"
    case "glb": return "model/gltf-binary"
    default: return "application/octet-stream"
    }
  }
}

/// WKUserContentController keeps its handlers alive: this breaks the cycle with the view controller.
final class WeakHandler: NSObject, WKScriptMessageHandler {
  weak var target: WKScriptMessageHandler?
  init(_ t: WKScriptMessageHandler) { target = t }
  func userContentController(_ u: WKUserContentController, didReceive m: WKScriptMessage) { target?.userContentController(u, didReceive: m) }
}
