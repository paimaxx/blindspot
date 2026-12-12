import SwiftUI
import AVFoundation

/// Blind Spot for iPhone: the web game inside a full-screen WKWebView (see GameViewController).
@main
struct BlindSpotMain: App {
  init() {
    // Like most games: follow the ring/silent switch, and play over (not stop) the player's own music.
    try? AVAudioSession.sharedInstance().setCategory(.ambient, options: [.mixWithOthers])
  }
  var body: some Scene {
    WindowGroup {
      GameView()
        .ignoresSafeArea()                     // the game pads itself for the notch and home bar (CSS safe-area insets)
        .statusBarHidden(true)
        .persistentSystemOverlays(.hidden)     // the home bar fades out while playing
        .background(Color(red: 18 / 255, green: 12 / 255, blue: 10 / 255))
    }
  }
}

struct GameView: UIViewControllerRepresentable {
  func makeUIViewController(context: Context) -> GameViewController { GameViewController() }
  func updateUIViewController(_ vc: GameViewController, context: Context) {}
}
